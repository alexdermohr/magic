import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "pull_ranked_record", Path(__file__).with_name("pull-ranked-record.py"))
pull = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pull)


class StoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.target = Path(temp.name) / "ranked.jsonl"

    def test_copy_follows_the_growing_record(self):
        pull.store(b"one\n", self.target)
        pull.store(b"one\ntwo\n", self.target)
        self.assertEqual(self.target.read_bytes(), b"one\ntwo\n")
        self.assertEqual(list(self.target.parent.iterdir()), [self.target])

    def test_unfinished_line_waits_for_the_next_run(self):
        pull.store(b"one\ntw", self.target)
        self.assertEqual(self.target.read_bytes(), b"one\n")
        pull.store(b"one\ntwo\n", self.target)
        self.assertEqual(self.target.read_bytes(), b"one\ntwo\n")

    def test_damaged_source_never_replaces_the_copy(self):
        pull.store(b"one\ntwo\n", self.target)
        for damaged in (b"", b"one\n", b"one\ntw", b"new\n", b"one\nTWO\nthree\n"):
            with self.subTest(damaged), self.assertRaises(SystemExit) as raised:
                pull.store(damaged, self.target)
            message = str(raised.exception)
            trimmed = damaged[: damaged.rfind(b"\n") + 1]
            self.assertIn("(8 bytes)", message)
            self.assertIn(f"source has {len(trimmed)} bytes", message)
            self.assertEqual(self.target.read_bytes(), b"one\ntwo\n")


if __name__ == "__main__":
    unittest.main()
