import importlib.util
from pathlib import Path
import unittest
import contextlib
import io
import json
import subprocess
import tempfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("manabrew-upstream-audit.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
OLD = {"repository": audit.UPSTREAM, "tag": "v3.81.0", "commit": "a" * 40}
NEW = {"repository": audit.UPSTREAM, "tag": "v3.101.0", "commit": "b" * 40}
APP = ["apps/manabrew/src/App.tsx"]


class UpstreamFirstTests(unittest.TestCase):
    def test_exact_identity(self):
        self.assertEqual(audit.decision(NEW, NEW, APP), "current")
        self.assertEqual(audit.decision(OLD, NEW, APP), "stale")
        self.assertEqual(audit.decision(NEW, {**NEW, "commit": "c" * 40}, APP), "stale")

    def test_integration_requires_dedicated_label(self):
        self.assertEqual(audit.decision(NEW, NEW, APP, {}, OLD), "unreviewed-integration")
        self.assertEqual(audit.decision(NEW, NEW, APP, {"labels": [{"name": "upstream-integration"}]}, OLD), "integration")
        self.assertEqual(audit.decision(NEW, NEW, APP, {}, NEW), "current")

    def test_scope(self):
        self.assertEqual(audit.decision(OLD, NEW, ["decks/a/deck.txt"]), "out-of-scope")
        self.assertEqual(audit.decision(OLD, NEW, ["docs/manabrew/MASTERPLAN.md"]), "out-of-scope")
        self.assertEqual(audit.decision(OLD, NEW, APP + ["decks/a/deck.txt"]), "stale")
        self.assertEqual(audit.decision(OLD, NEW), "stale")

    def test_exception_requires_both(self):
        label = {"labels": [{"name": "upstream-emergency"}]}
        body = {"body": "Upstream-First-Exception: #155 restore broken launch"}
        for partial in (label, body, {}):
            self.assertEqual(audit.decision(OLD, NEW, APP, partial), "stale")
        self.assertEqual(audit.decision(OLD, NEW, APP, label | body), "emergency")
        self.assertFalse(audit.emergency(label | {"body": "Upstream-First-Exception: #155"}))
        self.assertFalse(audit.emergency(label | {"body": "Upstream-First-Exception: #155\ntext"}))

    def test_annotated_and_lightweight(self):
        ref = "refs/tags/v3.101.0"
        self.assertEqual(audit.identity(NEW["tag"], f"{'a'*40} {ref}\n{'b'*40} {ref}^{{}}"), NEW)
        self.assertEqual(audit.identity(NEW["tag"], f"{'b'*40} {ref}"), NEW)

    def test_highest_stable_tag(self):
        refs = "\n".join(
            f"{'a'*40} refs/tags/{t}"
            for t in ("v3.99.0", "v3.106.0", "v3.106.0^{}", "v3.105.0", "v4.0.0-rc.1", "nightly")
        )
        self.assertEqual(audit.highest_stable_tag(refs), "v3.106.0")
        with self.assertRaises(ValueError):
            audit.highest_stable_tag(f"{'a'*40} refs/tags/nightly")

    def test_release_api_failure_falls_back_to_tags(self):
        tags = f"{'a'*40} refs/tags/v3.105.0\n{'b'*40} refs/tags/v3.106.0"
        def fake(*args):
            if args[0] == "gh":
                raise subprocess.CalledProcessError(1, args)
            if len(args) == 4:
                return tags
            return f"{'b'*40} refs/tags/v3.106.0"
        with patch.object(audit, "command", side_effect=fake), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(audit.latest(), {"repository": audit.UPSTREAM, "tag": "v3.106.0", "commit": "b" * 40})
        self.assertEqual(audit.SOURCE["latest"], "tags")

    def test_real_pr_merge_scope_and_baseline(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            def git(*args):
                return subprocess.check_output(["git", "-C", td, *args], text=True).strip()
            def write(path, content):
                target = root / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(content)
            def commit():
                git("add", ".")
                git("commit", "-qm", "test")
                return git("rev-parse", "HEAD")
            git("init", "-q")
            git("config", "user.name", "Test")
            git("config", "user.email", "test@example.invalid")
            write(audit.BASELINE, json.dumps(OLD))
            write("apps/manabrew/package.json", json.dumps({"version": "3.81.0"}))
            base = commit()
            event = root / "event.json"
            def check(labels=()):
                event.write_text(json.dumps({"pull_request": {"base": {"sha": base}, "labels": [{"name": x} for x in labels]}}))
                with patch.object(audit, "ROOT", root), patch.object(audit, "latest", return_value=NEW) as remote, patch("sys.argv", ["audit", "check", "--pr-event", str(event)]), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                    result = audit.main()
                    return result, remote.call_count
            write("decks/test.txt", "deck")
            commit()
            self.assertEqual(check(), (0, 0))
            git("reset", "--hard", base)
            event.unlink()
            write("apps/manabrew/feature.txt", "feature")
            commit()
            self.assertEqual(check(), (1, 1))
            git("reset", "--hard", base)
            event.unlink()
            write(audit.BASELINE, json.dumps(NEW))
            write("apps/manabrew/package.json", json.dumps({"version": "3.101.0"}))
            commit()
            self.assertEqual(check(), (1, 1))
            self.assertEqual(check(["upstream-integration"]), (0, 1))

    def test_missing_and_invalid_tags(self):
        for tag, refs in (("v3.101.0", ""), ("malformed", ""), ("v3.101.0", "bad refs/tags/v3.101.0")):
            with self.assertRaises(ValueError):
                audit.identity(tag, refs)


if __name__ == "__main__":
    unittest.main()
