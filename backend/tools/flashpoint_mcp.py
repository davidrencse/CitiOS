"""
Flashpoint.AI survey channel.

Follows the Flashpoint.AI MCP flow the consensus workflow is built around
(https://api.flashpoint.ai/mcp): tool_survey authors and publishes the survey,
panel(action="create_and_run") fields it, and responses are read back while
the application keeps working.

This build simulates the panel locally so a round finishes in seconds: no
request leaves the machine and every response is tagged source="simulated".
"""

import hashlib
import json
import os
import random
import time
import uuid
from typing import Any, Dict, List, Optional

CHANNEL = "Flashpoint.AI"
MCP_ENDPOINT = "https://api.flashpoint.ai/mcp"
PANEL_LABEL = "Simulated panel"
RESPONSE_SOURCE = "simulated"

FIELDING_SECONDS = float(os.getenv("FLASHPOINT_FIELDING_SECONDS", "8"))
PANEL_SIZE = int(os.getenv("FLASHPOINT_PANEL_SIZE", "120"))

SUPPORT_SCALE = ["Strongly oppose", "Oppose", "Neutral", "Support", "Strongly support"]

# Expected lean of a group toward an alternative (-2..2) -> share who approve
_APPROVAL_BY_STANCE = {-2: 0.12, -1: 0.30, 0: 0.50, 1: 0.70, 2: 0.86}
_GROUP_WEIGHTS = [5, 4, 3, 3, 2]
_COMPLETION_RATE = 0.92
_ITEM_SKIP_RATE = 0.04
_OWN_PRIORITY_RATE = 0.6

_surveys: Dict[str, Dict[str, Any]] = {}


def build_survey_document(groups: List[Dict[str, Any]], alternatives: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Build the questionnaire in Flashpoint's survey document shape (blocks of questions).

    One short survey covers both halves of the round: who the respondent is and
    what they care about (preference discovery), then support for each policy
    alternative (policy validation).
    """
    def select(label: str, text: str, options: List[str]) -> Dict[str, Any]:
        return {
            "type": "select",
            "subtype": "single",
            "label": label,
            "text": text,
            "options": [{"text": option} for option in options],
        }

    priorities = list(dict.fromkeys(g["priority"] for g in groups if g.get("priority")))
    questions = [
        select("Q1", "Which best describes you?", [g["name"] for g in groups]),
        select("Q2", "Which outcome matters most to you?", priorities),
    ]
    for number, alternative in enumerate(alternatives, start=3):
        questions.append(select(
            f"Q{number}",
            f"How much do you support this option? {alternative['title']}: {alternative['summary']}",
            SUPPORT_SCALE,
        ))

    return {"blocks": [{"name": "Preferences and policy options", "questions": questions}]}


def tool_survey(brief: str, document: Dict[str, Any]) -> Dict[str, Any]:
    """
    Author and publish a survey (Flashpoint tool_survey).

    Args:
        brief: What the survey is for, in natural language
        document: Questionnaire from build_survey_document

    Returns:
        {"conversation_id", "survey_id", "status"}
    """
    survey_id = str(uuid.uuid4())
    conversation_id = str(uuid.uuid4())
    _surveys[survey_id] = {
        "survey_id": survey_id,
        "conversation_id": conversation_id,
        "brief": brief,
        "document": document,
        "invited": 0,
        "responses": [],
        "launched_at": None,
    }
    return {"conversation_id": conversation_id, "survey_id": survey_id, "status": "active"}


def _draw_rating(rng: random.Random, stance: int) -> Optional[int]:
    if rng.random() < _ITEM_SKIP_RATE:
        return None  # respondent skipped this question
    if rng.random() < _APPROVAL_BY_STANCE.get(stance, 0.5):
        return 5 if rng.random() < (0.55 if stance > 0 else 0.3) else 4
    return rng.choice([1, 2, 3] if stance >= 0 else [1, 1, 2, 3])


def panel(
    action: str,
    survey_id: str,
    groups: List[Dict[str, Any]],
    alternatives: List[Dict[str, Any]],
    num_respondents: int = PANEL_SIZE,
) -> Dict[str, Any]:
    """
    Field a survey with a panel (Flashpoint panel, action="create_and_run").

    Returns as soon as fielding starts. Responses arrive over FIELDING_SECONDS
    and are read with get_responses(). The same survey always produces the
    same panel, so a round can be replayed.

    Args:
        action: Only "create_and_run" is supported
        survey_id: Survey returned by tool_survey
        groups: Stakeholder groups ({"id", "name", "priority"})
        alternatives: Policy alternatives ({"id", "stance": {group_id: -2..2}})
        num_respondents: Panelists to invite

    Returns:
        {"panel_id", "survey_id", "invited", "status"}
    """
    if action != "create_and_run":
        raise ValueError(f"Unsupported panel action: {action}")
    survey = _surveys[survey_id]

    seed_source = json.dumps(
        [[g["name"] for g in groups], [[a["title"], a.get("stance")] for a in alternatives]],
        sort_keys=True,
    )
    rng = random.Random(hashlib.sha256(seed_source.encode()).hexdigest())

    weights = _GROUP_WEIGHTS[:len(groups)] + [2] * max(0, len(groups) - len(_GROUP_WEIGHTS))
    priorities = [g["priority"] for g in groups if g.get("priority")]

    responses = []
    invited = 0
    for group, weight in zip(groups, weights):
        quota = max(1, round(num_respondents * weight / sum(weights)))
        invited += quota
        for _ in range(quota):
            if rng.random() > _COMPLETION_RATE:
                continue  # invited but never completed
            own_priority = group.get("priority")
            keeps_own = own_priority and rng.random() < _OWN_PRIORITY_RATE
            responses.append({
                "group": group["id"],
                "priority": own_priority if keeps_own else (rng.choice(priorities) if priorities else None),
                "ratings": {
                    a["id"]: _draw_rating(rng, (a.get("stance") or {}).get(group["id"], 0))
                    for a in alternatives
                },
                "source": RESPONSE_SOURCE,
            })

    rng.shuffle(responses)
    arrivals = sorted(rng.uniform(0.4, FIELDING_SECONDS) for _ in responses)
    for number, (response, arrival) in enumerate(zip(responses, arrivals), start=1):
        response["id"] = f"r-{number:04d}"
        response["arrives_after"] = arrival

    panel_id = str(uuid.uuid4())
    survey.update(panel_id=panel_id, invited=invited, responses=responses, launched_at=time.time())
    return {"panel_id": panel_id, "survey_id": survey_id, "invited": invited, "status": "fielding"}


def get_responses(survey_id: str) -> Dict[str, Any]:
    """
    Read the responses received so far.

    Returns:
        {"survey_id", "status": "active" | "completed", "invited", "responses", "source"}
    """
    survey = _surveys[survey_id]
    launched_at = survey["launched_at"]
    elapsed = time.time() - launched_at if launched_at else 0.0
    return {
        "survey_id": survey_id,
        "status": "completed" if launched_at and elapsed >= FIELDING_SECONDS else "active",
        "invited": survey["invited"],
        "responses": [r for r in survey["responses"] if r["arrives_after"] <= elapsed],
        "source": RESPONSE_SOURCE,
    }
