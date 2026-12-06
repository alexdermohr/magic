"""Offline regression fixtures for the real Manabrew deck export/update path."""
from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "apps" / "manabrew" / "scripts"
EXPORT = SCRIPTS / "generate-ipad-personal-decks.py"
UPDATE = SCRIPTS / "update-ipad-decks.py"


def card(name, identity, type_line, colors):
    return {
        "id": identity, "name": name, "set": "tst", "collector_number": "1",
        "type_line": type_line, "colors": colors, "color_identity": colors,
        "legalities": {"commander": "legal"}, "game_changer": False,
        "image_uris": {"normal": "https://example.invalid/normal",
                       "art_crop": "https://example.invalid/art"},
    }


class DeckExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        self.deck = self.source / "decks" / "sample" / "current.txt"
        self.deck.parent.mkdir(parents=True)
        self.deck.write_text("1 Sample Commander\n99 Forest\n")
        self.git("init", "-q")
        self.git("add", "decks")
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                 "commit", "-qm", "fixture")
        self.cache = self.root / "cards.json"
        self.cards = {
            "sample commander": card("Sample Commander", "commander-print",
                                     "Legendary Creature — Elf", ["G"]),
            "forest": card("Forest", "forest-print", "Basic Land — Forest", ["G"]),
            "island": card("Island", "island-print", "Basic Land — Island", ["U"]),
            "bala ged recovery": card("Bala Ged Recovery // Bala Ged Sanctuary",
                                      "dfc-print", "Sorcery // Land", ["G"]),
        }
        self.write_cache()
        self.dest = self.root / "personal-decks.json"

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.source), *args], text=True)

    def write_cache(self):
        self.cache.write_text(json.dumps(self.cards))

    def export(self, *args):
        return subprocess.run([sys.executable, str(EXPORT), str(self.source),
                               str(self.dest), str(self.cache), *args],
                              capture_output=True, text=True, timeout=30)

    def test_exact_hashes_and_distinct_same_commander_names(self):
        other = self.deck.parent.parent / "other" / "current.txt"
        other.parent.mkdir()
        other.write_text("1 Sample Commander\n1 Bala Ged Recovery // Bala Ged Sanctuary\n98 Forest\n")
        self.git("add", "decks")
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                 "commit", "-qm", "second deck")
        result = self.export()
        self.assertEqual(result.returncode, 0, result.stderr)
        entries = json.loads(self.dest.read_text())["decks"]
        self.assertEqual(len(entries), 2)
        self.assertEqual(len({entry["deck"]["name"] for entry in entries}), 2)
        self.assertEqual(len({entry["id"] for entry in entries}), 2)
        for entry in entries:
            path = self.deck.parent.parent / entry["slug"] / "current.txt"
            self.assertEqual(entry["sourceHash"], hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(len(entry["deck"]["cards"]) + len(entry["deck"]["commanders"]), 100)
            self.assertEqual(entry["deck"]["commanders"][0]["identity"]["name"], "Sample Commander")

    def test_wrong_color_banned_and_wrong_cached_name_preserve_previous_export(self):
        original = self.cards["forest"].copy()
        self.dest.write_text("previous export")
        for changed, expected in [
            ({**original, "color_identity": ["U"]}, "outside commander color identity"),
            ({**original, "legalities": {"commander": "banned"}}, "Commander legality"),
            ({**original, "name": "Plains"}, "resolved to a different card"),
            ({**original, "game_changer": None}, "missing Game Changer status"),
        ]:
            with self.subTest(expected=expected):
                self.cards["forest"] = changed
                self.write_cache()
                result = self.export()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(expected, result.stderr)
                self.assertEqual(self.dest.read_text(), "previous export")

    def test_incomplete_or_duplicate_list_fails_without_overwriting(self):
        self.dest.write_text("previous export")
        for content in ("1 Sample Commander\n98 Forest\n",
                        "1 Sample Commander\n1 Bala Ged Recovery\n"
                        "1 Bala Ged Recovery // Bala Ged Sanctuary\n97 Forest\n"):
            self.deck.write_text(content)
            result = self.export()
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(self.dest.read_text(), "previous export")

    def test_refresh_uses_exact_existing_prints_and_refuses_missing_response(self):
        args = [str(EXPORT), str(self.source), str(self.dest), str(self.cache),
                "--refresh-card-data"]
        wanted = [self.cards["forest"], self.cards["sample commander"]]
        requests = []

        def response(request, **_kwargs):
            requests.append(json.loads(request.data)["identifiers"])
            return io.BytesIO(json.dumps({"data": wanted}).encode())

        with patch.object(sys, "argv", args), patch("urllib.request.urlopen", side_effect=response), patch("time.sleep"):
            runpy.run_path(str(EXPORT), run_name="__main__")
        self.assertEqual(requests, [[{"id": "forest-print"}, {"id": "commander-print"}]])
        good = self.dest.read_bytes()
        with patch.object(sys, "argv", args), patch("urllib.request.urlopen",
                return_value=io.BytesIO(b'{"data": []}')), patch("time.sleep"):
            with self.assertRaisesRegex(ValueError, "Unresolved exact card"):
                runpy.run_path(str(EXPORT), run_name="__main__")
        self.assertEqual(self.dest.read_bytes(), good)

    def test_source_snapshot_rejects_ignored_deck(self):
        snapshot = runpy.run_path(str(UPDATE))["source_snapshot"]
        revision, hashes = snapshot(self.source)
        self.assertEqual(hashes, {"sample": hashlib.sha256(self.deck.read_bytes()).hexdigest()})
        self.assertEqual(revision, self.git("rev-parse", "HEAD").strip())
        (self.source / ".git/info/exclude").write_text("decks/ignored/\n")
        ignored = self.source / "decks/ignored/current.txt"
        ignored.parent.mkdir()
        ignored.write_bytes(self.deck.read_bytes())
        with self.assertRaisesRegex(ValueError, "exactly Git-tracked"):
            snapshot(self.source)

    def test_exported_hashes_rejects_duplicate_or_invalid_identity(self):
        hashes = runpy.run_path(str(UPDATE))["exported_hashes"]
        entry = {"slug": "sample", "sourceHash": "1" * 64}
        self.assertEqual(hashes({"decks": [entry]}), {"sample": "1" * 64})
        for entries in ([entry, entry], [{**entry, "sourceHash": "invalid"}]):
            with self.assertRaisesRegex(ValueError, "Invalid or duplicate"):
                hashes({"decks": entries})

    @unittest.skipUnless(shutil.which("node"), "offline asset generator needs Node")
    def test_deck_only_candidate_keeps_base_and_static_assets(self):
        base = self.root / "base"
        base.mkdir()
        for filename in ("index.html", "config.js", "offline-sw.js", "offline-setup.html",
                         "manifest.webmanifest", "engine.wasm"):
            (base / filename).write_text(f"unchanged {filename}")
        (base / "personal-decks.json").write_text('{"decks": []}')
        (base / "a").mkdir()
        # Pre-existing image files prevent any network access in this test.
        for value in self.cards.values():
            stem = hashlib.sha256(value["id"].encode()).hexdigest()[:14]
            for suffix in (".webp", "-art.jpg"):
                (base / "a" / (stem + suffix)).write_bytes(b"x" * 1600)
        subprocess.run(["node", str(SCRIPTS / "generate-offline-assets.mjs"), str(base)],
                       check=True, capture_output=True)
        old_manifest = (base / "offline-assets.json").read_bytes()
        candidate = self.root / "candidate"
        command = [sys.executable, str(UPDATE), str(base), str(candidate),
                   "--source", str(self.source), "--cache", str(self.cache),
                   "--cached-card-data"]
        out = subprocess.run(command, capture_output=True, text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        summary = json.loads(out.stdout)
        self.assertEqual(summary["status"], "built")
        self.assertEqual(summary["decks"], 1)
        self.assertEqual(summary["candidate"], str(candidate))
        self.assertIn("Decks:", out.stderr)
        self.assertEqual((base / "offline-assets.json").read_bytes(), old_manifest)
        self.assertEqual((base / "personal-decks.json").read_text(), '{"decks": []}')
        self.assertEqual((candidate / "engine.wasm").read_bytes(), (base / "engine.wasm").read_bytes())
        self.assertEqual(len(json.loads((candidate / "personal-decks.json").read_text())["decks"]), 1)
        self.assertNotEqual((candidate / "offline-assets.json").read_bytes(), old_manifest)
        again = subprocess.run(command, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(again.returncode, 0)
        skipped = self.root / "skipped"
        no_op = [sys.executable, str(UPDATE), str(candidate), str(skipped),
                 "--source", str(self.source), "--cache", str(self.root / "missing-cache"),
                 "--if-changed"]
        unchanged = subprocess.run(no_op, capture_output=True, text=True, timeout=30)
        self.assertEqual(unchanged.returncode, 0, unchanged.stderr)
        self.assertEqual(json.loads(unchanged.stdout)["status"], "unchanged")
        self.assertIsNone(json.loads(unchanged.stdout)["candidate"])
        self.assertFalse(json.loads(unchanged.stdout)["freshCardData"])
        self.assertFalse(skipped.exists())
        self.deck.write_text("1 Sample Commander\n1 Bala Ged Recovery\n98 Forest\n")
        dirty = subprocess.run(no_op, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(dirty.returncode, 0)
        self.assertIn("must be committed", dirty.stderr)
        self.git("add", "decks")
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                 "commit", "-qm", "changed deck")
        changed = subprocess.run([*no_op[:7], str(self.cache), "--if-changed",
                                  "--cached-card-data"], capture_output=True, text=True, timeout=30)
        self.assertEqual(changed.returncode, 0, changed.stderr)
        self.assertEqual(json.loads(changed.stdout)["status"], "built")
        self.assertEqual(json.loads((skipped / "personal-decks.json").read_text())["decks"][0]["sourceHash"],
                         hashlib.sha256(self.deck.read_bytes()).hexdigest())
        # A corrupt source artifact cannot become a new release candidate.
        (base / "engine.wasm").write_text("tampered")
        rejected = self.root / "rejected"
        command[3] = str(rejected)
        failed = subprocess.run(command, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("differs from manifest", failed.stderr)
        self.assertFalse(rejected.exists())


if __name__ == "__main__":
    unittest.main()
