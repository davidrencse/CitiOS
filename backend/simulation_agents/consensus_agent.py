"""
Consensus Agent - surfaces constituent preferences and finds the policy
alternative with the strongest cross-group agreement.

One round runs in a background thread so the API never blocks:
1. Discover: stakeholder groups, their priorities, concerns and objections,
   plus 3-5 policy alternatives, inferred by the LLM from the civic issue and
   any policy document already analyzed.
2. Survey: one short Flashpoint.AI survey covers preference discovery and the
   alternatives, so a single round of feedback validates both.
3. Score: consensus_scoring ranks the alternatives. The LLM never does the math.
"""

import json
import os
import sys
import threading
import time
import traceback
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from . import llm as genai
from .consensus_scoring import MIN_SAMPLE, build_rationale, score_consensus
from .thoughts_stream_agent import emit_thought, AgentType, ThoughtType

sys.path.append(os.path.dirname(os.path.dirname(__file__)))
from tools import flashpoint_mcp

# Discovery falls back to a generic template past this, so a round never hangs
DISCOVERY_TIMEOUT = float(os.getenv("CONSENSUS_DISCOVERY_TIMEOUT", "10"))

_rounds: Dict[str, Dict[str, Any]] = {}
_lock = threading.Lock()


def _text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _stance(value: Any) -> int:
    try:
        return max(-2, min(2, int(round(float(value)))))
    except (TypeError, ValueError):
        return 0


def _normalize(data: Dict[str, Any]) -> Dict[str, Any]:
    """Validate discovery output and give every group and alternative a stable id."""
    raw_groups = [g for g in (data.get("stakeholders") or []) if isinstance(g, dict) and g.get("name")][:5]
    raw_alternatives = [a for a in (data.get("alternatives") or []) if isinstance(a, dict) and a.get("title")][:5]
    if len(raw_groups) < 2 or len(raw_alternatives) < 3:
        raise ValueError("discovery returned too few stakeholders or alternatives")

    groups = [
        {
            "id": f"g{number}",
            "name": _text(g["name"], 60),
            "description": _text(g.get("description"), 160),
            "priority": _text(g.get("priority"), 80),
            "concern": _text(g.get("concern"), 160),
            "objection": _text(g.get("objection"), 160),
        }
        for number, g in enumerate(raw_groups, start=1)
    ]

    alternatives = []
    for number, a in enumerate(raw_alternatives, start=1):
        stance = a.get("stance") if isinstance(a.get("stance"), list) else []
        alternatives.append({
            "id": f"p{number}",
            "title": _text(a["title"], 80),
            "summary": _text(a.get("summary"), 240),
            "tradeoff": _text(a.get("tradeoff"), 160),
            # Expected lean of each group, used only to seed the survey panel
            "stance": {
                g["id"]: _stance(stance[index] if index < len(stance) else 0)
                for index, g in enumerate(groups)
            },
        })

    return {"stakeholders": groups, "alternatives": alternatives}


def _template(issue: str) -> Dict[str, Any]:
    """Generic stakeholders and alternatives, used when the model is unavailable."""
    return {
        "stakeholders": [
            {"name": "Renters", "description": "Residents who rent in the affected area",
             "priority": "Affordable housing costs", "concern": "Being priced out or displaced",
             "objection": "Benefits may not reach current tenants"},
            {"name": "Homeowners", "description": "Long-term owners near the affected area",
             "priority": "Neighborhood stability", "concern": "Construction, parking and traffic",
             "objection": "Change is too fast and too large"},
            {"name": "Local business owners", "description": "Shops and employers serving the area",
             "priority": "Customer access", "concern": "Disruption during implementation",
             "objection": "Costs fall on small businesses first"},
            {"name": "Commuters", "description": "People who travel through the area daily",
             "priority": "Reliable travel times", "concern": "Longer or less predictable trips",
             "objection": "Their trips were not considered"},
        ],
        "alternatives": [
            {"title": "Adopt the proposal in full", "summary": f"Implement the full proposal now: {issue[:120]}",
             "tradeoff": "Fastest results, largest disruption", "stance": [2, -2, -1, 0]},
            {"title": "Phased rollout with review points",
             "summary": "Implement in stages, with a public review before each stage proceeds.",
             "tradeoff": "Slower benefits, more room to correct course", "stance": [1, 1, 1, 1]},
            {"title": "Pilot in one district first",
             "summary": "Run a one-year pilot in the most affected district and publish the results.",
             "tradeoff": "Limited reach, strong evidence before scaling", "stance": [0, 1, 1, 0]},
            {"title": "Keep current rules, add mitigation funding",
             "summary": "Leave the rules unchanged and fund targeted relief for the groups most affected.",
             "tradeoff": "Least disruption, least change to the underlying problem", "stance": [-2, 2, 0, 1]},
        ],
    }


def _discover(issue: str, city: str, context: str) -> Tuple[Dict[str, Any], str]:
    """Infer stakeholders, preferences and alternatives. Returns (discovery, source)."""
    prompt = f"""You are a civic policy analyst. Identify who is affected by this civic issue and draft policy alternatives.

Civic issue: {issue}
City: {city or "not specified"}
Policy document context (may be empty): {context or "none"}

Return ONLY valid JSON with this EXACT structure:
{{
  "stakeholders": [
    {{"name": "group name, max 4 words", "description": "who they are, max 12 words",
      "priority": "what they want most, max 5 words", "concern": "main worry, max 10 words",
      "objection": "likely objection, max 12 words"}}
  ],
  "alternatives": [
    {{"title": "max 6 words", "summary": "one concrete, actionable sentence, max 25 words",
      "tradeoff": "main trade-off, max 12 words",
      "stance": [<one integer per stakeholder, same order, -2 strongly opposed to 2 strongly in favor>]}}
  ]
}}

RULES:
- Exactly 4 stakeholder groups with genuinely different interests, each with a different priority
- Exactly 4 distinct, actionable alternatives that serve different priorities and trade-offs
- One alternative must be polarizing: strongly favored by some groups, strongly opposed by others
- One alternative must be a balanced compromise that no group strongly opposes
- Be specific to this issue and place"""

    model = genai.GenerativeModel(
        generation_config={"response_mime_type": "application/json", "temperature": 0.3}
    )
    # Not a "with" block: leaving it would wait for a slow call to finish
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        response = pool.submit(model.generate_content, prompt).result(timeout=DISCOVERY_TIMEOUT)
        return _normalize(json.loads(response.text)), "llm"
    except Exception as e:
        print(f"⚠️  Consensus discovery fell back to the generic template: {type(e).__name__} {e}")
        return _normalize(_template(issue)), "template"
    finally:
        pool.shutdown(wait=False)


def _document_context() -> str:
    """Parsed text of the uploaded policy document, or "" when there is none."""
    try:
        from .document_manager import get_parsed_context
        return (get_parsed_context() or "")[:2500]
    except Exception as e:
        print(f"⚠️  Consensus round continuing without document context: {e}")
        return ""


def _run_round(round_id: str) -> None:
    round_ = _rounds[round_id]
    issue = round_["issue"]
    try:
        context = _document_context()

        emit_thought(AgentType.CONSENSUS, ThoughtType.ACTION,
                     f"Identifying stakeholder groups for: {issue[:80]}", {"round": round_id})
        discovery, source = _discover(issue, round_["city"], context)
        groups, alternatives = discovery["stakeholders"], discovery["alternatives"]
        round_.update(stakeholders=groups, alternatives=alternatives,
                      discovery_source=source, has_document=bool(context))
        emit_thought(AgentType.CONSENSUS, ThoughtType.OBSERVATION,
                     f"Found {len(groups)} stakeholder groups and drafted {len(alternatives)} policy alternatives",
                     {"round": round_id, "groups": [g["name"] for g in groups]})

        document = flashpoint_mcp.build_survey_document(groups, alternatives)
        survey = flashpoint_mcp.tool_survey(brief=f"Short constituent survey on: {issue}", document=document)
        fielding = flashpoint_mcp.panel("create_and_run", survey["survey_id"], groups, alternatives)
        round_.update(survey={**survey, "document": document, "invited": fielding["invited"]}, stage="collecting")
        emit_thought(AgentType.CONSENSUS, ThoughtType.ACTION,
                     f"Survey sent through {flashpoint_mcp.CHANNEL}: collecting responses from {fielding['invited']} panelists",
                     {"round": round_id, "survey_id": survey["survey_id"]})
    except Exception as e:
        traceback.print_exc()
        round_.update(stage="error", error=str(e))
        emit_thought(AgentType.CONSENSUS, ThoughtType.ERROR, f"Consensus round failed: {e}", {"round": round_id})


def start_round(issue: str, city: str = "") -> Dict[str, Any]:
    """
    Start a consensus round for a civic issue.

    Returns immediately with the round in its "discovering" stage; poll
    get_round() for preferences, survey progress and scores.
    """
    round_id = uuid.uuid4().hex[:12]
    _rounds[round_id] = {
        "id": round_id,
        "issue": issue.strip(),
        "city": city.strip(),
        "stage": "discovering",
        "error": None,
        "created_at": datetime.now().isoformat(),
        "started": time.time(),
    }
    threading.Thread(target=_run_round, args=(round_id,), daemon=True).start()
    return get_round(round_id)


def _reported_priorities(groups: List[Dict[str, Any]], responses: List[Dict[str, Any]]) -> Dict[str, Optional[Dict[str, Any]]]:
    """Most-chosen priority per group, only where enough people answered."""
    reported = {}
    for g in groups:
        answers = [r["priority"] for r in responses if r["group"] == g["id"] and r.get("priority")]
        if len(answers) < MIN_SAMPLE:
            reported[g["id"]] = None
            continue
        label, count = min(Counter(answers).items(), key=lambda item: (-item[1], item[0]))
        reported[g["id"]] = {
            "label": label,
            "share_pct": round(count * 100 / len(answers), 1),
            "n": len(answers),
            "matches_inferred": label == g.get("priority"),
        }
    return reported


def get_round(round_id: str) -> Optional[Dict[str, Any]]:
    """
    Current state of a round, scored from the responses received so far.

    Returns:
        Round snapshot for the consensus dashboard, or None if unknown
    """
    round_ = _rounds.get(round_id)
    if not round_:
        return None

    groups = round_.get("stakeholders") or []
    alternatives = round_.get("alternatives") or []
    survey = round_.get("survey")

    snapshot: Dict[str, Any] = {
        "id": round_["id"],
        "issue": round_["issue"],
        "city": round_["city"],
        "stage": round_["stage"],
        "error": round_["error"],
        "created_at": round_["created_at"],
        "stakeholders": [dict(g, responses=0, reported_priority=None) for g in groups],
        "alternatives": [{k: v for k, v in a.items() if k != "stance"} for a in alternatives],
        "survey": None,
        "consensus": None,
        "rationale": None,
    }

    if survey:
        fielding = flashpoint_mcp.get_responses(survey["survey_id"])
        responses = fielding["responses"]
        result = score_consensus([a["id"] for a in alternatives], [g["id"] for g in groups], responses)
        rationale = build_rationale(
            result,
            {a["id"]: a["title"] for a in alternatives},
            {g["id"]: g["name"] for g in groups},
        )

        with _lock:
            just_completed = fielding["status"] == "completed" and round_["stage"] == "collecting"
            if just_completed:
                round_.update(stage="complete", completed_in=round(time.time() - round_["started"], 1))
        if just_completed and rationale:
            emit_thought(AgentType.CONSENSUS, ThoughtType.DECISION,
                         f"Strongest compromise: {rationale}", {"round": round_id})

        reported = _reported_priorities(groups, responses)
        for g in snapshot["stakeholders"]:
            g["responses"] = result["group_responses"].get(g["id"], 0)
            g["reported_priority"] = reported.get(g["id"])

        snapshot.update(
            stage=round_["stage"],
            consensus=result,
            rationale=rationale,
            survey={
                "survey_id": survey["survey_id"],
                "conversation_id": survey["conversation_id"],
                "channel": flashpoint_mcp.CHANNEL,
                "panel": flashpoint_mcp.PANEL_LABEL,
                "status": "closed" if fielding["status"] == "completed" else "fielding",
                "invited": fielding["invited"],
                "responses": len(responses),
                "questions": [
                    {"label": q["label"], "text": q["text"], "options": [o["text"] for o in q["options"]]}
                    for block in survey["document"]["blocks"]
                    for q in block["questions"]
                ],
            },
        )

    snapshot["elapsed_seconds"] = round_.get("completed_in") or round(time.time() - round_["started"], 1)

    if groups:
        inferred_from = "the civic issue and the uploaded policy document" if round_.get("has_document") else "the civic issue"
        if round_.get("discovery_source") == "llm":
            preferences = {"source": "AI-inferred",
                           "detail": f"Inferred by {genai.DEFAULT_MODEL} from {inferred_from}. Not constituent responses."}
        else:
            preferences = {"source": "Generic template",
                           "detail": "The model was unavailable, so a generic stakeholder template was used. Not constituent responses."}
        snapshot["provenance"] = {
            "preferences": preferences,
            "responses": {"source": f"{flashpoint_mcp.CHANNEL} survey",
                          "detail": f"{flashpoint_mcp.PANEL_LABEL}. Each respondent self-identifies a group, then rates every alternative."},
            "scoring": {"source": "Deterministic",
                        "detail": f"Maximin ranking computed in code, no LLM. Approval is a rating of 4 or 5 out of 5; a group needs {MIN_SAMPLE} answers to count."},
        }

    return snapshot
