#!/usr/bin/env python3
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location("delta", Path(__file__).with_name("manabrew-delta.py"))
delta = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(delta)

COMMIT = "a" * 40


class AreaTest(unittest.TestCase):
    def test_grouping(self):
        self.assertEqual(delta.area("package.json"), "(root files)")
        self.assertEqual(delta.area("src/lib/x.ts"), "src/lib")
        self.assertEqual(delta.area("src/featureFlags.ts"), "src")
        self.assertEqual(delta.area("manabrew-rs/crates/manabot/src/a.rs"), "manabrew-rs/crates/manabot")
        self.assertEqual(delta.area("manabrew-rs/Cargo.toml"), "manabrew-rs")
        self.assertEqual(delta.area("patches/x.patch"), "patches")

    def test_numstat_counts_lines_and_binary_files(self):
        areas = delta.parse_numstat("3\t2\tsrc/lib/a.ts\n1\t0\tsrc/lib/b.ts\n-\t-\tpublic/x.png\n")
        self.assertEqual(areas, {"public": {"lines": 0, "files": 1}, "src/lib": {"lines": 6, "files": 2}})


class EvaluateTest(unittest.TestCase):
    areas = {"src/lib": {"lines": 10, "files": 1}, "scripts": {"lines": 5, "files": 1}}

    def budget(self, **changes):
        base = {"baseline": COMMIT, "total": 15, "areas": {"src/lib": 10, "scripts": 5}}
        base.update(changes)
        return base

    def test_within_budget(self):
        self.assertEqual(delta.evaluate(COMMIT, self.areas, self.budget()), ([], []))

    def test_growth_fails(self):
        problems, _ = delta.evaluate(COMMIT, self.areas, self.budget(total=14, areas={"src/lib": 9, "scripts": 5}))
        self.assertEqual(len(problems), 2)
        self.assertIn("src/lib", problems[0])
        self.assertIn("total", problems[1])

    def test_new_area_fails(self):
        problems, _ = delta.evaluate(COMMIT, self.areas, self.budget(total=20, areas={"src/lib": 10}))
        self.assertEqual(problems, ["scripts: +5 changed lines in a new area without budget"])

    def test_shrink_only_hints(self):
        problems, hints = delta.evaluate(COMMIT, self.areas,
                                         self.budget(total=30, areas={"src/lib": 20, "scripts": 5, "ops": 3}))
        self.assertEqual(problems, [])
        self.assertEqual(len(hints), 2)

    def test_other_baseline_fails(self):
        problems, _ = delta.evaluate("b" * 40, self.areas, self.budget())
        self.assertEqual(len(problems), 1)
        self.assertIn("update", problems[0])


if __name__ == "__main__":
    unittest.main()
