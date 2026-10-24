"""
Consensus Scoring Engine - deterministic ranking of policy alternatives.

Ranks alternatives by their minimum stakeholder-group approval (maximin), with
average group approval as the tiebreaker. No LLM calls and no randomness: the
same responses always produce the same result. Missing answers are left out of
the denominators, and a group/alternative cell with too few answers is reported
as insufficient instead of being estimated.
"""

from fractions import Fraction
from typing import Any, Dict, List, Optional

APPROVE_RATING = 4                 # 4-5 on the 1-5 support scale count as approval
MIN_SAMPLE = 5                     # answers needed before a cell's rate is used
MAJORITY = Fraction(1, 2)          # below this, a group is underserved by the pick
DISAGREEMENT_GAP = Fraction(1, 4)  # gap between groups that counts as unresolved


def _pct(value: Optional[Fraction]) -> Optional[float]:
    return None if value is None else round(float(value) * 100, 1)


def _valid_rating(rating: Any) -> bool:
    return isinstance(rating, (int, float)) and not isinstance(rating, bool) and 1 <= rating <= 5


def score_consensus(
    policies: List[str],
    groups: List[str],
    responses: List[Dict[str, Any]],
    min_sample: int = MIN_SAMPLE,
) -> Dict[str, Any]:
    """
    Score policy alternatives across stakeholder groups.

    Args:
        policies: Ordered policy ids
        groups: Ordered stakeholder group ids
        responses: [{"group": id, "ratings": {policy_id: 1-5 or None}}]
        min_sample: Answers a cell needs before its approval rate is used

    Returns:
        Approval matrix, ranked policies, the recommended compromise,
        unresolved disagreements, underserved groups and data gaps
    """
    min_sample = max(1, min_sample)
    counts = {p: {g: [0, 0] for g in groups} for p in policies}  # [answered, approved]
    group_responses = {g: 0 for g in groups}
    ignored = 0

    for response in responses:
        group = response.get("group")
        if group not in group_responses:
            ignored += 1
            continue
        group_responses[group] += 1
        ratings = response.get("ratings") or {}
        for p in policies:
            rating = ratings.get(p)
            if not _valid_rating(rating):
                continue  # unanswered: left out of the denominator, never imputed
            cell = counts[p][group]
            cell[0] += 1
            if rating >= APPROVE_RATING:
                cell[1] += 1

    # Exact fractions so equal rates compare equal (3/5 == 6/10) when ranking
    rates: Dict[str, Dict[str, Fraction]] = {}
    matrix: Dict[str, Dict[str, Dict[str, Any]]] = {}
    for p in policies:
        rates[p] = {}
        matrix[p] = {}
        for g in groups:
            answered, approved = counts[p][g]
            sufficient = answered >= min_sample
            if sufficient:
                rates[p][g] = Fraction(approved, answered)
            matrix[p][g] = {
                "n": answered,
                "approve": approved,
                "approval_pct": _pct(rates[p].get(g)),
                "sufficient": sufficient,
            }

    # A policy is ranked once enough groups have usable data to compare
    needed_groups = max(1, min(2, len(groups)))
    keys = {}  # policy -> (min approval, average approval)
    for p in policies:
        known = list(rates[p].values())
        if len(known) >= needed_groups:
            keys[p] = (min(known), sum(known, Fraction(0)) / len(known))

    ranked = sorted(keys, key=lambda p: (-keys[p][0], -keys[p][1], policies.index(p)))
    rank_of: Dict[str, int] = {}
    for position, p in enumerate(ranked):
        previous = ranked[position - 1] if position else None
        tied = previous is not None and keys[previous] == keys[p]
        rank_of[p] = rank_of[previous] if tied else position + 1

    def first_group_at(p: str, rate: Fraction) -> str:
        return next(g for g in groups if rates[p].get(g) == rate)

    def summarize(p: str) -> Dict[str, Any]:
        summary = {
            "id": p,
            "rank": None,
            "status": "insufficient_data",
            "min_approval_pct": None,
            "avg_approval_pct": None,
            "min_group": None,
            "spread_pct": None,
            "groups_with_data": len(rates[p]),
            "groups_total": len(groups),
        }
        if p in keys:
            low, average = keys[p]
            summary.update(
                rank=rank_of[p],
                status="ranked",
                min_approval_pct=_pct(low),
                avg_approval_pct=_pct(average),
                min_group=first_group_at(p, low),
                spread_pct=_pct(max(rates[p].values()) - low),
            )
        return summary

    policy_summaries = [summarize(p) for p in ranked] + [summarize(p) for p in policies if p not in keys]

    recommended = None
    if ranked:
        top = ranked[0]
        without_data = [g for g in groups if g not in rates[top]]
        recommended = {
            "policy_id": top,
            "min_approval_pct": _pct(keys[top][0]),
            "avg_approval_pct": _pct(keys[top][1]),
            "min_group": first_group_at(top, keys[top][0]),
            "tied_with": [p for p in ranked[1:] if keys[p] == keys[top]],
            "provisional": bool(without_data),
            "groups_without_data": without_data,
        }

    gaps = []
    for p in ranked:
        low, high = min(rates[p].values()), max(rates[p].values())
        if high - low >= DISAGREEMENT_GAP:
            gaps.append((high - low, {
                "policy_id": p,
                "gap_pct": _pct(high - low),
                "most_supportive": first_group_at(p, high),
                "most_supportive_pct": _pct(high),
                "least_supportive": first_group_at(p, low),
                "least_supportive_pct": _pct(low),
            }))
    gaps.sort(key=lambda item: -item[0])  # stable: equal gaps keep rank order
    disagreements = [entry for _, entry in gaps]

    underserved = []
    if recommended:
        top = recommended["policy_id"]
        for g in groups:
            rate = rates[top].get(g)
            if rate is None or rate >= MAJORITY:
                continue
            options = [(rates[p][g], p) for p in ranked if g in rates[p]]
            best_rate = max(option_rate for option_rate, _ in options)
            underserved.append({
                "group": g,
                "approval_pct": _pct(rate),
                "best_policy_id": next(p for option_rate, p in options if option_rate == best_rate),
                "best_approval_pct": _pct(best_rate),
            })

    if not recommended:
        status = "insufficient_data"
    elif recommended["provisional"]:
        status = "provisional"
    else:
        status = "ok"

    return {
        "status": status,
        "min_sample": min_sample,
        "approve_rating": APPROVE_RATING,
        "total_responses": sum(group_responses.values()),
        "ignored_responses": ignored,
        "group_responses": group_responses,
        "matrix": matrix,
        "policies": policy_summaries,
        "recommended": recommended,
        "disagreements": disagreements,
        "underserved": underserved,
        "insufficient_groups": [
            {"group": g, "responses": group_responses[g]} for g in groups if group_responses[g] < min_sample
        ],
    }


def build_rationale(
    result: Dict[str, Any],
    policy_names: Dict[str, str],
    group_names: Dict[str, str],
) -> Optional[str]:
    """Explain the recommendation in plain language, using only the scored numbers."""
    recommended = result.get("recommended")
    if not recommended:
        return None

    ranked = [p for p in result["policies"] if p["rank"] is not None]
    top = next(p for p in ranked if p["id"] == recommended["policy_id"])
    others = [p for p in ranked if p["id"] != top["id"]]

    parts = [
        f"{policy_names.get(top['id'], top['id'])} has the highest floor of support: "
        f"{top['min_approval_pct']:.0f}% approval in its least supportive group "
        f"({group_names.get(top['min_group'], top['min_group'])}) and "
        f"{top['avg_approval_pct']:.0f}% on average across {top['groups_with_data']} groups."
    ]

    popular = max(others, key=lambda p: p["avg_approval_pct"], default=None)
    if popular and popular["avg_approval_pct"] > top["avg_approval_pct"]:
        parts.append(
            f"{policy_names.get(popular['id'], popular['id'])} averages higher "
            f"({popular['avg_approval_pct']:.0f}%) but falls to {popular['min_approval_pct']:.0f}% among "
            f"{group_names.get(popular['min_group'], popular['min_group'])}."
        )
    elif others:
        runner_up = others[0]
        parts.append(
            f"The next-best floor is {runner_up['min_approval_pct']:.0f}% "
            f"({policy_names.get(runner_up['id'], runner_up['id'])})."
        )

    if recommended["tied_with"]:
        tied = ", ".join(policy_names.get(p, p) for p in recommended["tied_with"])
        parts.append(f"Tied on both minimum and average approval with {tied}.")
    if recommended["provisional"]:
        missing = ", ".join(group_names.get(g, g) for g in recommended["groups_without_data"])
        parts.append(f"Provisional: not enough responses yet from {missing}.")

    return " ".join(parts)
