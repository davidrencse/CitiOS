"""
Tests for the consensus scoring engine.

Run from backend/:  python -m unittest discover -s tests -v
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from simulation_agents.consensus_scoring import build_rationale, score_consensus


def cohort(group, ratings_by_policy):
    """One response per position: {"P": [5, 4, None]} -> three respondents in the group."""
    size = max(len(ratings) for ratings in ratings_by_policy.values())
    return [
        {"group": group, "ratings": {p: ratings[i] for p, ratings in ratings_by_policy.items() if i < len(ratings)}}
        for i in range(size)
    ]


APPROVE_3_OF_5 = [5, 5, 4, 2, 1]
APPROVE_4_OF_5 = [5, 5, 4, 4, 1]
APPROVE_2_OF_5 = [5, 4, 2, 2, 1]
ALL_APPROVE = [5, 5, 5, 4, 4]
NONE_APPROVE = [1, 1, 2, 3, 3]
APPROVE_1_OF_5 = [5, 1, 1, 2, 3]


def by_id(result):
    return {p["id"]: p for p in result["policies"]}


class ApprovalRates(unittest.TestCase):
    def test_ratings_of_four_and_five_count_as_approval(self):
        result = score_consensus(["P"], ["a", "b"], cohort("a", {"P": [5, 4, 3, 2, 1]}) + cohort("b", {"P": ALL_APPROVE}))
        self.assertEqual(result["matrix"]["P"]["a"], {"n": 5, "approve": 2, "approval_pct": 40.0, "sufficient": True})
        self.assertEqual(result["matrix"]["P"]["b"]["approval_pct"], 100.0)
        self.assertEqual(result["total_responses"], 10)


class MaximinRanking(unittest.TestCase):
    def test_highest_minimum_beats_highest_average(self):
        responses = (
            cohort("a", {"popular": ALL_APPROVE, "compromise": APPROVE_3_OF_5})
            + cohort("b", {"popular": ALL_APPROVE, "compromise": APPROVE_3_OF_5})
            + cohort("c", {"popular": NONE_APPROVE, "compromise": APPROVE_3_OF_5})
        )
        result = score_consensus(["popular", "compromise"], ["a", "b", "c"], responses)
        scores = by_id(result)

        self.assertEqual([p["id"] for p in result["policies"]], ["compromise", "popular"])
        self.assertEqual(result["recommended"]["policy_id"], "compromise")
        self.assertEqual(scores["compromise"]["min_approval_pct"], 60.0)
        self.assertEqual(scores["popular"]["min_approval_pct"], 0.0)
        self.assertEqual(scores["popular"]["min_group"], "c")
        self.assertGreater(scores["popular"]["avg_approval_pct"], scores["compromise"]["avg_approval_pct"])
        self.assertEqual(result["status"], "ok")

    def test_average_breaks_a_tie_on_minimum(self):
        responses = (
            cohort("a", {"X": APPROVE_3_OF_5, "Y": APPROVE_3_OF_5})
            + cohort("b", {"X": APPROVE_4_OF_5, "Y": ALL_APPROVE})
        )
        result = score_consensus(["X", "Y"], ["a", "b"], responses)
        scores = by_id(result)

        self.assertEqual(scores["X"]["min_approval_pct"], scores["Y"]["min_approval_pct"])
        self.assertEqual([p["id"] for p in result["policies"]], ["Y", "X"])
        self.assertEqual((scores["Y"]["rank"], scores["X"]["rank"]), (1, 2))
        self.assertEqual(result["recommended"]["tied_with"], [])

    def test_exact_tie_shares_a_rank_and_is_reported(self):
        responses = (
            cohort("a", {"X": APPROVE_3_OF_5, "Y": APPROVE_4_OF_5, "Z": APPROVE_1_OF_5})
            + cohort("b", {"X": APPROVE_4_OF_5, "Y": APPROVE_3_OF_5, "Z": APPROVE_1_OF_5})
        )
        result = score_consensus(["X", "Y", "Z"], ["a", "b"], responses)
        scores = by_id(result)

        self.assertEqual((scores["X"]["rank"], scores["Y"]["rank"], scores["Z"]["rank"]), (1, 1, 3))
        self.assertEqual(result["recommended"]["policy_id"], "X")  # input order, never arbitrary
        self.assertEqual(result["recommended"]["tied_with"], ["Y"])

    def test_equal_rates_from_different_sample_sizes_tie_exactly(self):
        # 3/5 and 6/10 are both 60%: neither may win on floating point noise
        group_a = cohort("a", {"X": APPROVE_3_OF_5 + [None] * 5, "Y": APPROVE_3_OF_5 * 2})
        group_b = cohort("b", {"X": ALL_APPROVE, "Y": ALL_APPROVE})
        result = score_consensus(["X", "Y"], ["a", "b"], group_a + group_b)

        self.assertEqual(result["matrix"]["X"]["a"]["n"], 5)
        self.assertEqual(result["matrix"]["Y"]["a"]["n"], 10)
        self.assertEqual([p["rank"] for p in result["policies"]], [1, 1])

    def test_result_does_not_depend_on_response_order(self):
        responses = (
            cohort("a", {"X": APPROVE_3_OF_5, "Y": APPROVE_2_OF_5})
            + cohort("b", {"X": APPROVE_4_OF_5, "Y": ALL_APPROVE})
        )
        forward = score_consensus(["X", "Y"], ["a", "b"], responses)
        backward = score_consensus(["X", "Y"], ["a", "b"], list(reversed(responses)))
        self.assertEqual(forward, backward)


class MissingData(unittest.TestCase):
    def test_unanswered_ratings_are_not_counted_as_disapproval(self):
        responses = cohort("a", {"P": ALL_APPROVE + [None] * 5}) + cohort("b", {"P": ALL_APPROVE})
        responses.append({"group": "a", "ratings": {}})
        result = score_consensus(["P"], ["a", "b"], responses)

        cell = result["matrix"]["P"]["a"]
        self.assertEqual((cell["n"], cell["approve"], cell["approval_pct"]), (5, 5, 100.0))
        self.assertEqual(result["group_responses"]["a"], 11)

    def test_invalid_ratings_and_unknown_groups_are_ignored(self):
        responses = cohort("a", {"P": ALL_APPROVE + ["5", 0, 6, True]}) + cohort("b", {"P": ALL_APPROVE})
        responses.append({"group": "visitors", "ratings": {"P": 1}})
        result = score_consensus(["P"], ["a", "b"], responses)

        self.assertEqual(result["matrix"]["P"]["a"]["n"], 5)
        self.assertEqual(result["ignored_responses"], 1)

    def test_small_groups_are_reported_as_insufficient_not_estimated(self):
        responses = (
            cohort("a", {"P": APPROVE_4_OF_5, "Q": APPROVE_3_OF_5})
            + cohort("b", {"P": APPROVE_3_OF_5, "Q": APPROVE_3_OF_5})
            + cohort("c", {"P": [1, 1], "Q": [5, 5]})
        )
        result = score_consensus(["P", "Q"], ["a", "b", "c"], responses, min_sample=5)

        cell = result["matrix"]["P"]["c"]
        self.assertEqual((cell["n"], cell["approval_pct"], cell["sufficient"]), (2, None, False))
        self.assertEqual(result["status"], "provisional")
        self.assertEqual(result["recommended"]["policy_id"], "P")
        self.assertEqual(result["recommended"]["min_approval_pct"], 60.0)  # from a and b only
        self.assertTrue(result["recommended"]["provisional"])
        self.assertEqual(result["recommended"]["groups_without_data"], ["c"])
        self.assertEqual(result["insufficient_groups"], [{"group": "c", "responses": 2}])
        self.assertEqual(by_id(result)["P"]["groups_with_data"], 2)

    def test_no_responses_produces_no_scores(self):
        result = score_consensus(["P", "Q"], ["a", "b"], [])

        self.assertEqual(result["status"], "insufficient_data")
        self.assertIsNone(result["recommended"])
        self.assertEqual([p["rank"] for p in result["policies"]], [None, None])
        self.assertEqual([p["min_approval_pct"] for p in result["policies"]], [None, None])
        self.assertTrue(all(cell["approval_pct"] is None for row in result["matrix"].values() for cell in row.values()))
        self.assertEqual(result["disagreements"], [])
        self.assertEqual(result["underserved"], [])
        self.assertIsNone(build_rationale(result, {}, {}))

    def test_one_group_with_data_is_not_enough_to_rank(self):
        result = score_consensus(["P"], ["a", "b"], cohort("a", {"P": ALL_APPROVE}))

        self.assertIsNone(result["recommended"])
        self.assertEqual(result["policies"][0]["status"], "insufficient_data")
        self.assertEqual(result["matrix"]["P"]["a"]["approval_pct"], 100.0)


class Insights(unittest.TestCase):
    def setUp(self):
        responses = (
            cohort("a", {"R": APPROVE_4_OF_5, "S": ALL_APPROVE})
            + cohort("b", {"R": APPROVE_4_OF_5, "S": APPROVE_1_OF_5})
            + cohort("c", {"R": APPROVE_2_OF_5, "S": APPROVE_3_OF_5})
        )
        self.result = score_consensus(["R", "S"], ["a", "b", "c"], responses)

    def test_underserved_group_and_its_closest_alternative(self):
        self.assertEqual(self.result["recommended"]["policy_id"], "R")
        self.assertEqual(self.result["underserved"], [
            {"group": "c", "approval_pct": 40.0, "best_policy_id": "S", "best_approval_pct": 60.0}
        ])

    def test_disagreements_are_listed_largest_gap_first(self):
        gaps = [(d["policy_id"], d["gap_pct"]) for d in self.result["disagreements"]]
        self.assertEqual(gaps, [("S", 80.0), ("R", 40.0)])
        widest = self.result["disagreements"][0]
        self.assertEqual((widest["most_supportive"], widest["least_supportive"]), ("a", "b"))

    def test_rationale_uses_names_and_scored_numbers(self):
        text = build_rationale(self.result, {"R": "Phased rollout", "S": "Full build"}, {"c": "Renters", "b": "Owners"})
        self.assertIn("Phased rollout has the highest floor of support: 40% approval", text)
        self.assertIn("(Renters)", text)
        self.assertNotIn("Provisional", text)


if __name__ == "__main__":
    unittest.main()
