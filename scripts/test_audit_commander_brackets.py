import tempfile
import unittest
from pathlib import Path

from audit_commander_brackets import (
    assess_names, audit_repository, count_compatible_bracket, load_policy, summarize,
    compact_card, scan_oracle,
)


class CommanderPolicyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.policy = load_policy()

    def assess(self, *names):
        return assess_names(list(names), self.policy)

    def test_exact_category_counts(self):
        self.assertEqual(self.policy["effective_date"], "2026-12-14")
        self.assertEqual(
            {key: len(value) for key, value in self.policy["categories"].items()},
            {"disruption": 17, "tutors": 15, "resource_advantage": 11,
             "permanent_fast_mana": 12, "combo_pieces": 4},
        )

    def test_b3_three_nonfast_is_within_card_limits(self):
        result = self.assess("Mana Drain", "Entomb", "Rhystic Study", "Sol Ring")
        self.assertEqual(result["game_changers"], 3)
        self.assertEqual(result["permanent_fast_mana"], 0)
        self.assertEqual(result["b3_gc_conflicts"], [])
        self.assertEqual(result["minimum_by_gc_counts_only"], 3)

    def test_single_fast_mana_requires_at_least_b4(self):
        for name in self.policy["categories"]["permanent_fast_mana"]:
            with self.subTest(name=name):
                result = self.assess(name, "Sol Ring")
                self.assertEqual(result["b3_gc_conflicts"], ["permanent_fast_mana"])
                self.assertEqual(result["minimum_by_gc_counts_only"], 4)

    def test_b4_limits_and_b5(self):
        for gc, fast, expected in [(0, 0, 1), (3, 0, 3), (4, 0, 4),
                                   (6, 3, 4), (7, 0, 5), (4, 4, 5)]:
            with self.subTest(gc=gc, fast=fast):
                self.assertEqual(count_compatible_bracket(gc, fast, self.policy), expected)

    def test_added_removed_and_unbans(self):
        for name in self.policy["added_game_changers"]:
            with self.subTest(name=name):
                self.assertEqual(self.assess(name)["game_changers"], 1)
        for name in self.policy["removed_game_changers"]:
            with self.subTest(name=name):
                self.assertEqual(self.assess(name)["game_changers"], 0)
        result = self.assess("Griselbrand", "Sylvan Primordial", "Mana Crypt", "Lutri, the Spellchaser")
        self.assertEqual(result["game_changers"], 2)
        self.assertEqual(result["named_format_bans"], ["Mana Crypt"])
        self.assertEqual(result["companion_only_ban_candidates"], ["Lutri, the Spellchaser"])
        self.assertEqual(result["unbanned_present"], ["Griselbrand", "Sylvan Primordial"])

    def test_card_name_normalization(self):
        result = self.assess("GAEA’S CRADLE", "Gaea's Cradle", " mana drain ")
        self.assertEqual(result["game_changers"], 2)
        self.assertEqual(result["permanent_fast_mana"], 1)

    def test_oracle_extra_turn_and_land_review_candidates(self):
        grant = scan_oracle("Temporal Trespass", "Take an extra turn after this one.")
        prevention = scan_oracle("Trouble in Pairs", "If an opponent would begin an extra turn, that player skips that turn instead.")
        self.assertTrue(grant["extra_turn_text"])
        self.assertTrue(prevention["extra_turn_text"])
        self.assertTrue(scan_oracle("Sylvan Primordial", "Destroy target noncreature permanent.")["named_land_denial_candidate"])
        self.assertTrue(scan_oracle("Incendiary Command", "Destroy target nonbasic land.")["land_interaction_text"])
        self.assertFalse(scan_oracle("Basic", "Add {G}.")["land_interaction_text"])

    def test_legendary_artifact_creature_commander_candidate(self):
        card = {"name": "Trazyn the Infinite", "oracle_id": "test",
                "type_line": "Legendary Artifact Creature — Necron",
                "oracle_text": "Deathtouch", "color_identity": ["B"],
                "legalities": {"commander": "legal"}, "games": ["paper"],
                "released_at": "2022-10-07", "layout": "normal"}
        self.assertTrue(compact_card(card)["commander_candidate"])
        card["type_line"] = "Artifact Creature — Necron"
        self.assertFalse(compact_card(card)["commander_candidate"])

    def test_current_and_history_preserved_and_errors_visible(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            current = root / "decks/example/current.txt"
            archive = root / "decks/example/versions/old.txt"
            archive.parent.mkdir(parents=True)
            current.write_text("Commander\n1 Griselbrand\nDeck\n99 Swamp\n", encoding="utf-8")
            archive.write_text("Commander\n1 Griselbrand\nDeck\n1 Mana Crypt\n98 Swamp\n", encoding="utf-8")
            original = archive.read_bytes()
            rows = audit_repository(root, self.policy)
            self.assertEqual(len(rows), 2)
            self.assertEqual(summarize(rows)["with_named_bans"], 1)
            self.assertEqual(summarize(rows)["with_structural_error"], 0)
            self.assertEqual(archive.read_bytes(), original)
            archive.write_text("unknown line\n", encoding="utf-8")
            rows = audit_repository(root, self.policy)
            self.assertEqual(summarize(rows)["with_unparsed_lines"], 1)
            self.assertEqual(summarize(rows)["with_structural_error"], 1)


if __name__ == "__main__":
    unittest.main()
