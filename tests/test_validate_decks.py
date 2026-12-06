"""Regression tests for the repository's offline, intentionally narrow contract."""
from __future__ import annotations

from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from validate_decks import (
    COPY_LIMITS, INTERCHANGEABLE_NAMES, DeckValidationError,
    validate_list, validate_repository,
)


class DeckValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "decks" / "sample").mkdir(parents=True)
        (self.root / "README.md").write_text("", encoding="utf-8")
        (self.root / "decks" / "README.md").write_text("", encoding="utf-8")
        self.deck = self.root / "decks" / "sample" / "current.txt"
        self.write_deck("1 Sample Commander\n99 Plains\n")

    def write_deck(self, content: str) -> None:
        self.deck.write_text(content, encoding="utf-8")

    def write_index(self, text: str, *, root: bool = False) -> None:
        index = self.root / "README.md" if root else self.root / "decks" / "README.md"
        index.write_text(text, encoding="utf-8")

    def test_plain_list_and_basics_pass(self) -> None:
        self.assertEqual(validate_list(self.deck), "Sample Commander")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_sectioned_single_commander(self) -> None:
        self.write_deck("Commander\n1 Sample Commander\nDeck\n99 Island\n")
        self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_sectioned_two_commanders(self) -> None:
        self.write_deck("Commander\n1 Sample Commander\n1 Second Commander\nDeck\n98 Island\n")
        self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_wrong_header_position_is_rejected(self) -> None:
        self.write_deck("Commander\nDeck\n1 Sample Commander\n99 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "section headers"):
            validate_list(self.deck)

    def test_wrong_count_is_rejected(self) -> None:
        self.write_deck("1 Sample Commander\n98 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "expected 100"):
            validate_list(self.deck)

    def test_nonbasic_duplicate_is_rejected(self) -> None:
        self.write_deck("1 Sample Commander\n1 Sol Ring\n1 sol ring\n97 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "duplicate nonbasic"):
            validate_list(self.deck)

    def test_unicode_equivalent_duplicate_is_rejected(self) -> None:
        self.write_deck("1 Sample Commander\n1 Caf\u00e9\n1 Cafe\u0301\n97 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "duplicate nonbasic"):
            validate_list(self.deck)

    def test_nonbasic_quantity_is_rejected(self) -> None:
        self.write_deck("1 Sample Commander\n2 Sol Ring\n97 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "nonbasic"):
            validate_list(self.deck)

    def test_either_interchangeable_name_alone_is_accepted(self) -> None:
        for pair in INTERCHANGEABLE_NAMES:
            for name in pair:
                with self.subTest(name=name):
                    self.write_deck(f"1 Sample Commander\n1 {name}\n98 Plains\n")
                    self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_interchangeable_names_share_singleton_limit_in_both_orders(self) -> None:
        for pair in INTERCHANGEABLE_NAMES:
            for first, second in (pair, pair[::-1]):
                with self.subTest(first=first, second=second):
                    self.write_deck(f"1 Sample Commander\n1 {first}\n1 {second}\n97 Plains\n")
                    with self.assertRaisesRegex(DeckValidationError, "maximum 1"):
                        validate_list(self.deck)

    def test_interchangeable_commander_and_deck_card_share_limit(self) -> None:
        self.write_deck("Commander\n1 Rick, Steadfast Leader\nDeck\n"
                        "1 greymond, avacyn's stalwart\n98 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "maximum 1"):
            validate_list(self.deck)

    def test_identical_interchangeable_name_twice_is_rejected(self) -> None:
        for name in INTERCHANGEABLE_NAMES[0]:
            with self.subTest(name=name):
                self.write_deck(f"1 Sample Commander\n2 {name}\n97 Plains\n")
                with self.assertRaisesRegex(DeckValidationError, "maximum 1"):
                    validate_list(self.deck)

    def test_dfc_front_and_full_interchangeable_names_share_limit(self) -> None:
        self.write_deck("1 Sample Commander\n1 Hawkins National Laboratory\n"
                        "1 Havengul Laboratory // Havengul Mystery\n97 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "maximum 1"):
            validate_list(self.deck)

    def test_front_and_full_multiface_name_share_singleton_limit(self) -> None:
        self.write_deck("1 Sample Commander\n1 Bala Ged Recovery\n"
                        "1 Bala Ged Recovery // Bala Ged Sanctuary\n97 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "maximum 1"):
            validate_list(self.deck)

    def test_distinct_functional_reprints_are_not_aliased(self) -> None:
        self.write_deck("1 Sample Commander\n1 Evolving Wilds\n"
                        "1 Terramorphic Expanse\n97 Plains\n")
        self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_all_documented_copy_allowances_accept_multiple_copies(self) -> None:
        for name, limit in COPY_LIMITS.items():
            quantity = 99 if limit is None else limit
            with self.subTest(name=name):
                self.write_deck(f"1 Sample Commander\n{quantity} {name}\n"
                                + (f"{99 - quantity} Plains\n" if quantity < 99 else ""))
                self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_fixed_copy_limits_reject_one_over_limit(self) -> None:
        for name, limit in (("Nazgûl", 9), ("Seven Dwarves", 7)):
            with self.subTest(name=name):
                self.write_deck(f"1 Sample Commander\n{limit + 1} {name}\n{98 - limit} Plains\n")
                with self.assertRaisesRegex(DeckValidationError, f"maximum {limit}"):
                    validate_list(self.deck)

    def test_copy_limits_aggregate_split_case_and_unicode_spellings(self) -> None:
        self.write_deck("1 Sample Commander\n4 NAZGÛL\n5 Nazgu\u0302l\n90 Plains\n")
        self.assertEqual(validate_list(self.deck), "Sample Commander")
        self.write_deck("1 Sample Commander\n4 NAZGÛL\n6 Nazgu\u0302l\n89 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "maximum 9"):
            validate_list(self.deck)

    def test_any_number_exception_still_requires_100_cards(self) -> None:
        self.write_deck("1 Sample Commander\n100 Relentless Rats\n")
        with self.assertRaisesRegex(DeckValidationError, "expected 100"):
            validate_list(self.deck)

    def test_basic_land_names_are_case_insensitive(self) -> None:
        self.write_deck("1 Sample Commander\n49 Plains\n50 plains\n")
        self.assertEqual(validate_list(self.deck), "Sample Commander")

    def test_malformed_card_line_is_rejected(self) -> None:
        self.write_deck("1 Sample Commander\n1Sol Ring\n98 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "invalid"):
            validate_list(self.deck)

    def test_commander_count_is_one(self) -> None:
        self.write_deck("2 Sample Commander\n98 Plains\n")
        with self.assertRaisesRegex(DeckValidationError, "first card"):
            validate_list(self.deck)

    def test_missing_deck_current_is_rejected(self) -> None:
        (self.root / "decks" / "orphan").mkdir()
        with self.assertRaisesRegex(DeckValidationError, "orphan/current.txt"):
            validate_repository(self.root)

    def test_index_relative_valid_link(self) -> None:
        (self.root / "decks" / "sample" / "analysis.md").write_text("# OK\n")
        self.write_index('[analysis](sample/analysis.md "details")\n')
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_index_relative_missing_link_is_rejected(self) -> None:
        self.write_index("[analysis](sample/missing.md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_index_angle_link_with_spaces(self) -> None:
        (self.root / "decks" / "sample" / "notes file.md").write_text("OK\n")
        self.write_index('[analysis](<sample/notes file.md> "details")\n')
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_balanced_parentheses_in_valid_inline_link(self) -> None:
        (self.root / "decks" / "sample" / "foo(bar(1)).md").write_text("OK\n")
        self.write_index("[analysis](sample/foo(bar(1)).md)\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_missing_balanced_parenthesis_link_is_rejected(self) -> None:
        (self.root / "decks" / "sample" / "foo(1").write_text("truncated")
        self.write_index("[analysis](sample/foo(1).md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_escaped_parentheses_in_valid_inline_link(self) -> None:
        (self.root / "decks" / "sample" / "foo(1).md").write_text("OK\n")
        self.write_index(r"[analysis](sample/foo\(1\).md)" + "\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_inner_list_marker_does_not_close_existing_fence(self) -> None:
        ticks = chr(96) * 3
        self.write_index(ticks + "\n"
                         "- " + ticks + "\n"
                         "[example](sample/missing.md)\n"
                         + ticks + "\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_inner_list_marker_does_not_hide_link_after_real_closer(self) -> None:
        ticks = chr(96) * 3
        self.write_index(ticks + "\n- " + ticks + "\n" + ticks
                         + "\n[real](sample/missing.md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_nested_image_percent_encoded_filename_is_valid(self) -> None:
        (self.root / "decks" / "sample" / "preview image.png").write_bytes(b"PNG")
        self.write_index("[![preview](decks/sample/preview%20image.png)](README.md)\n", root=True)
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_nested_image_percent_encoded_missing_filename_is_rejected(self) -> None:
        self.write_index("[![preview](decks/sample/missing%20image.png)](README.md)\n", root=True)
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_nested_label_keeps_visible_literal_deck_references(self) -> None:
        (self.root / "decks" / "sample" / "preview.png").write_bytes(b"PNG")
        self.write_index(
            "[see decks/sample/not-present [![preview](decks/sample/preview.png)]](README.md)\n",
            root=True,
        )
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_escaped_backslash_before_fragment_points_to_backslash_filename(self) -> None:
        (self.root / "decks" / "sample" / ("foo" + chr(92))).write_text("OK")
        self.write_index("[file](sample/foo" + chr(92) * 2 + "#section)\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_escaped_backslash_must_not_turn_fragment_into_filename(self) -> None:
        (self.root / "decks" / "sample" / "foo#section").write_text("OK")
        self.write_index("[file](sample/foo" + chr(92) * 2 + "#section)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_nested_image_inside_link_with_missing_image_is_rejected(self) -> None:
        self.write_index("[![preview](sample/missing.png)](sample/current.txt)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_nested_image_inside_link_with_existing_image_is_accepted(self) -> None:
        (self.root / "decks" / "sample" / "preview.png").write_bytes(b"PNG")
        self.write_index("[![preview](sample/preview.png)](sample/current.txt)\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_nested_bracket_labels_accept_existing_destinations(self) -> None:
        (self.root / "decks" / "sample" / "ok.md").write_text("OK")
        for label in ("outer [inner]", r"escaped \] bracket", r"escaped \[ bracket"):
            with self.subTest(label=label):
                self.write_index(f"[{label}](sample/ok.md)\n")
                self.assertEqual(len(validate_repository(self.root)), 1)

    def test_nested_bracket_labels_detect_missing_destinations(self) -> None:
        for label in ("outer [inner]", r"escaped \] bracket", r"escaped \[ bracket"):
            with self.subTest(label=label):
                self.write_index(f"[{label}](sample/missing.md)\n")
                with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
                    validate_repository(self.root)

    def test_escaped_filename_punctuation_is_not_fragment_or_query(self) -> None:
        for char in ("#", "?"):
            with self.subTest(char=char):
                filename = "foo" + char + "bar.md"
                (self.root / "decks" / "sample" / filename).write_text("OK")
                self.write_index("[file](sample/foo" + chr(92) + char + "bar.md)\n")
                self.assertEqual(len(validate_repository(self.root)), 1)

    def test_escaped_filename_punctuation_missing_is_rejected(self) -> None:
        for char in ("#", "?"):
            with self.subTest(char=char):
                self.write_index("[file](sample/missing" + chr(92) + char + "file.md)\n")
                with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
                    validate_repository(self.root)

    def test_escaped_filename_then_regular_fragment(self) -> None:
        (self.root / "decks" / "sample" / "foo#bar.md").write_text("OK")
        self.write_index(r"[file](sample/foo\#bar.md#section)" + "\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_list_contained_fence_does_not_hide_following_live_link(self) -> None:
        ticks = chr(96) * 3
        self.write_index("- " + ticks + "python\n"
                         "  example\n"
                         "  " + ticks + "\n"
                         "[real](sample/missing.md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_list_contained_fence_example_links_are_ignored(self) -> None:
        ticks = chr(96) * 3
        self.write_index("- " + ticks + "python\n"
                         "  [example](sample/missing.md)\n"
                         "  " + ticks + "\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_existing_directory_link_without_slash(self) -> None:
        (self.root / "decks" / "sample" / "versions").mkdir()
        self.write_index("[versions](sample/versions)\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_root_relative_link(self) -> None:
        self.write_index("[deck](/decks/sample/current.txt)\n", root=True)
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_plain_documented_deck_path_must_exist(self) -> None:
        self.write_index("The list decks/sample/missing.txt is referenced.\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_extensionless_literal_directory_is_validated(self) -> None:
        self.write_index("See decks/sample/versions for snapshots.\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)
        (self.root / "decks" / "sample" / "versions").mkdir()
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_plain_existing_deck_path_in_inline_code(self) -> None:
        self.write_index("See " + chr(96) + "decks/sample/current.txt" + chr(96) + ".\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_external_urls_with_deck_paths_are_ignored(self) -> None:
        self.write_index("[site](https://example.org/decks/wrong.md)\n"
                         "https://example.org/decks/missing.md\n"
                         "[site](//example.org/decks/wrong.txt)\n", root=True)
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_external_link_cannot_mask_adjacent_local_link(self) -> None:
        self.write_index("[site](https://example.org/decks/wrong.md)"
                         "[missing](sample/missing.md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_fenced_code_is_an_example_not_a_reference(self) -> None:
        ticks = chr(96) * 3
        self.write_index(ticks + "\n[example](sample/missing.md)\n"
                         "decks/sample/missing.md\n" + ticks + "\n")
        self.assertEqual(len(validate_repository(self.root)), 1)

    def test_backtick_in_info_string_does_not_open_fence(self) -> None:
        ticks = chr(96) * 3
        self.write_index(ticks + " " + chr(96) + "invalid" + chr(96) + "\n"
                         "[real](sample/missing.md)\n" + ticks + "\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_html_comment_delimiters_in_different_fences_do_not_hide_link(self) -> None:
        ticks = chr(96) * 3
        self.write_index(
            ticks + "\n<!--\n" + ticks + "\n"
            "[real](sample/missing.md)\n" +
            ticks + "\n-->\n" + ticks + "\n"
        )
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_multiline_html_comment_missing_reference_is_reported(self) -> None:
        (self.root / "decks" / "sample" / "analysis.md").write_text("# OK\n")
        self.write_index(
            "<!--\n[example](sample/missing.md)\n-->\n"
            "[real](sample/analysis.md)\n"
        )
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_html_comment_local_paths_are_checked_conservatively(self) -> None:
        self.write_index("<!-- [example](sample/missing.md) -->\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_inline_code_comment_delimiters_cannot_hide_live_links(self) -> None:
        self.write_index(chr(96) + "<!--" + chr(96) +
                         " [live](sample/missing.md) " +
                         chr(96) + "-->" + chr(96) + "\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_local_link_cannot_escape_repository(self) -> None:
        self.write_index("[bad](../../outside.md)\n")
        with self.assertRaisesRegex(DeckValidationError, "missing local reference"):
            validate_repository(self.root)

    def test_missing_index_is_rejected(self) -> None:
        (self.root / "README.md").unlink()
        with self.assertRaisesRegex(DeckValidationError, "Markdown index"):
            validate_repository(self.root)

    def test_symlinked_current_is_rejected(self) -> None:
        self.deck.unlink()
        self.deck.symlink_to(self.root / "README.md")
        with self.assertRaisesRegex(DeckValidationError, "regular current.txt"):
            validate_repository(self.root)


if __name__ == "__main__":
    unittest.main()
