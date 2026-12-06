import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from match_summary import summarize, summarize_events

INGEST_PATH = Path(__file__).resolve().parents[1] / "ingest-events.py"
SPEC = importlib.util.spec_from_file_location("ingest_events", INGEST_PATH)
ingest = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ingest)


class MatchSummaryTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = ingest.open_db(Path(self.temp.name) / "events.db")
        self.addCleanup(self.db.close)
        self.fingerprint = "a" * 64
        self.other = "b" * 64

    def start(self, game_id, *, players=None, engine="Forge", date="2026-12-01"):
        if players is None:
            players = [
                {"username": "private-human", "deck_name": "secret-label",
                 "is_bot": False, "deck_fingerprint": self.fingerprint},
                {"username": "bot-one", "is_bot": True, "deck_fingerprint": self.fingerprint},
                {"username": "bot-two", "is_bot": True, "deck_fingerprint": self.other},
                {"username": "bot-three", "is_bot": True},
            ]
        ingest.ingest_game_started(self.db, {
            "game_id": game_id, "ts": date + "T12:00:00Z",
            "engine": engine, "format": "Commander", "hosted": True,
            "players": players,
        })

    def end(self, game_id, *, reason="game_over", reported=True,
            winner="private-human", game_over=True):
        ingest.ingest_game_ended(self.db, {
            "game_id": game_id, "ts": "2026-12-01T13:00:00Z",
            "duration_s": 3600, "reason": reason, "reported": reported,
            "winner": winner, "game_over": game_over,
        })

    def test_scored_seats_are_version_and_role_specific(self):
        self.start("game-private")
        self.end("game-private")
        self.start("another-game")
        self.end("another-game", winner="bot-two")
        self.db.execute("UPDATE game_players SET deck_fingerprint=upper(deck_fingerprint) "
                        "WHERE game_id='another-game'")
        report = summarize(self.db)
        self.assertEqual(report["games"][0]["games"], 2)
        self.assertEqual(report["games"][0]["outcome"], "decided")
        self.assertEqual(report["games"][0]["mean_duration_s"], 3600)
        rows = {(r["role"], r["deck_fingerprint"]): r for r in report["deck_versions"]}
        human = rows[("human", self.fingerprint)]
        self.assertEqual((human["wins"], human["losses"], human["win_rate"]), (1, 1, 0.5))
        self.assertEqual(len(report["deck_versions"]), 3)
        self.assertEqual(rows[("bot", self.fingerprint)]["decided_seats"], 2)
        self.assertEqual(rows[("bot", self.fingerprint)]["wins"], 0)
        self.assertEqual(rows[("bot", self.other)]["wins"], 1)
        self.assertEqual(report["unidentified_decided_seats"], 2)
        # Opt-in labels retain the exact scoring cohort and version. Multiple
        # observed labels are not allowed to split or merge the underlying counts.
        self.db.execute("UPDATE game_players SET deck_name='another-label', commander='Test Commander' "
                        "WHERE game_id='another-game' AND username='private-human'")
        self.start("not-scored")
        self.db.execute("UPDATE game_players SET deck_name='unscored-private-label' "
                        "WHERE game_id='not-scored'")
        local = summarize(self.db, local_labels=True)
        local_rows = {(r["role"], r["deck_fingerprint"]): r for r in local["deck_versions"]}
        self.assertEqual(local_rows[("human", self.fingerprint)]["local_deck_labels"], [
            {"deck_name": "another-label", "commander": "Test Commander"},
            {"deck_name": "secret-label", "commander": None},
        ])
        self.assertEqual(local_rows[("bot", self.fingerprint)]["local_deck_labels"], [])
        self.assertEqual(local_rows[("human", self.fingerprint)]["wins"], 1)
        self.assertEqual(local_rows[("human", self.fingerprint)]["decided_seats"], 2)
        for row in local["deck_versions"]:
            row.pop("local_deck_labels")
        self.assertEqual(local, summarize(self.db))
        self.assertNotIn("unscored-private-label", json.dumps(summarize(self.db, local_labels=True)))
        self.assertNotIn("private-human", json.dumps(summarize(self.db, local_labels=True)))
        encoded = json.dumps(report)
        for private in ("private-human", "secret-label", "game-private", "bot-one", "another-game"):
            self.assertNotIn(private, encoded)

    def test_only_verified_decided_games_contribute_to_win_rate(self):
        for game_id in ("incomplete", "fatal", "unreported", "drawlike", "missing-winner", "short-roster"):
            self.start(game_id)
        self.end("fatal", reason="engine_fatal", game_over=True)
        self.end("unreported", reported=False)
        self.end("drawlike", winner=None)
        self.end("missing-winner", winner="not-a-seat")
        self.end("short-roster")
        self.db.execute("DELETE FROM game_players WHERE game_id='short-roster' AND username='bot-three'")
        report = summarize(self.db)
        self.assertEqual({row["outcome"] for row in report["games"]}, {
            "incomplete", "nonresult", "unverified_end", "completed_without_attributed_winner",
            "unmatched_winner", "inconsistent_roster",
        })
        self.assertEqual(report["deck_versions"], [])
        self.assertEqual(report["unidentified_decided_seats"], 0)

    def test_scope_and_malformed_fingerprints(self):
        self.start("rust", engine="Manabrew")
        self.end("rust")
        self.start("outside", date="2026-11-30")
        self.end("outside")
        self.start("probe", players=[{"username": "probe-01", "is_bot": False},
                                     {"username": "opponent", "is_bot": True}])
        self.end("probe", winner="probe-01")
        self.start("offline")
        self.end("offline")
        self.db.execute("UPDATE games SET source='offline' WHERE game_id='offline'")
        self.start("invalid-hash")
        self.end("invalid-hash")
        self.db.execute("UPDATE game_players SET deck_fingerprint='private-value' "
                        "WHERE game_id='invalid-hash' AND username='private-human'")
        report = summarize(self.db, "2026-12-01", "2026-12-02")
        self.assertEqual(sum(r["games"] for r in report["games"]), 1)
        self.assertEqual(report["unidentified_decided_seats"], 2)
        self.assertNotIn("private-value", json.dumps(report))
        with self.assertRaises(ValueError):
            summarize(self.db, "2026-12-02", "2026-12-01")

    def test_daily_files_match_database_and_preserve_inputs(self):
        directory = Path(self.temp.name) / "relay"
        directory.mkdir()
        start = {
            "event": "game_started", "game_id": "private-game-id",
            "ts": "2026-12-01T23:59:00Z", "engine": "Forge",
            "format": "Commander", "hosted": True,
            "players": [
                {"username": "private-human", "is_bot": False,
                 "deck_name": "Private deck", "commander": "Test Commander",
                 "deck_fingerprint": self.fingerprint},
                {"username": "bot-one", "is_bot": True,
                 "deck_fingerprint": self.other},
            ],
        }
        end = {
            "event": "game_ended", "game_id": start["game_id"],
            "ts": "2026-12-02T00:01:00Z", "duration_s": 120,
            "reason": "game_over", "game_over": True, "reported": True,
            "winner": "private-human",
        }
        lines = [json.dumps(event) + "\n" for event in (start, end)]
        first = directory / "events-2026-12-01.jsonl"
        second = directory / "events-2026-12-02.jsonl"
        first.write_text(lines[0])
        second.write_text(lines[0] + lines[1] + '{"partial":')
        # A hub spool and unrelated file must not be interpreted as daily data.
        (directory / "spool-ignored.jsonl").write_text("not JSON\n")
        before = {f.name: f.read_bytes() for f in directory.iterdir()}
        for line in lines:
            ingest.ingest_line(self.db, line.rstrip("\n"))
        for labels in (False, True):
            with self.subTest(local_labels=labels):
                local = summarize_events(directory, until="2026-12-02",
                                         local_labels=labels)
                self.assertEqual(local.pop("input"), {
                    "kind": "relay_daily_events", "files": 2,
                    "unique_match_events": 2, "files_with_partial_tail": 1,
                })
                self.assertEqual(local, summarize(self.db, until="2026-12-02",
                                                  local_labels=labels))
                self.assertEqual(local["games"][0]["outcome"], "decided")
                self.assertEqual(sum(r["wins"] for r in local["deck_versions"]), 1)
                encoded = json.dumps(local)
                self.assertNotIn("private-game-id", encoded)
                self.assertNotIn("private-human", encoded)
                self.assertEqual("Private deck" in encoded, labels)
        self.assertEqual(before, {f.name: f.read_bytes() for f in directory.iterdir()})

    def test_daily_files_fail_closed_on_missing_or_malformed_input(self):
        directory = Path(self.temp.name) / "relay"
        directory.mkdir()
        command = [sys.executable, "-B", str(Path(__file__).with_name("match_summary.py")),
                   "--events-dir", str(directory)]
        for payload in (None, "PRIVATE MALFORMED RECORD\n", "[]\n",
                        '{"event":"game_started","ts":"2026-12-01T00:00:00Z"}\n'):
            with self.subTest(payload=payload):
                if payload is not None:
                    (directory / "events-2026-12-01.jsonl").write_text(payload)
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertEqual(result.returncode, 2)
                self.assertEqual(result.stdout, "")
                self.assertNotIn("PRIVATE MALFORMED RECORD", result.stderr)

    def test_empty_database_is_not_a_zero_win_rate(self):
        report = summarize(self.db)
        self.assertEqual(report["games"], [])
        self.assertEqual(report["deck_versions"], [])
        self.assertEqual(report["unidentified_decided_seats"], 0)


if __name__ == "__main__":
    unittest.main()
