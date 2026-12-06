"""Aggregate Commander/Forge results from existing analytics or local relay events."""

import argparse
import datetime
import importlib.util
import json
import sqlite3
from contextlib import closing
from pathlib import Path


CLASSIFIED = """
WITH scoped AS (
    SELECT g.game_id, g.player_count AS pod_size,
           CASE WHEN g.hosted IN (0, 1) THEN g.hosted END AS hosted,
           g.ended_at, g.duration_s, g.end_reason, g.reported,
           g.game_over, g.winner
    FROM games g
    WHERE g.source = 'relay' AND lower(g.engine) = 'forge'
      AND lower(g.format) = 'commander' AND g.started_at IS NOT NULL
      AND (:since IS NULL OR g.started_at >= :since)
      AND (:until IS NULL OR g.started_at < :until)
      AND NOT EXISTS (
          SELECT 1 FROM game_players p WHERE p.game_id = g.game_id
          AND (lower(p.username) LIKE 'loadtest%' OR lower(p.username) LIKE 'probe%')
      )
), roster AS (
    SELECT s.game_id, count(p.username) AS seats,
           sum(CASE WHEN p.is_bot = 0 THEN 1 ELSE 0 END) AS humans,
           sum(CASE WHEN p.is_bot IN (0, 1) THEN 1 ELSE 0 END) AS known_roles,
           sum(CASE WHEN p.username = s.winner THEN 1 ELSE 0 END) AS winner_matches
    FROM scoped s LEFT JOIN game_players p ON p.game_id = s.game_id
    GROUP BY s.game_id
), classified AS (
    SELECT s.*,
           CASE WHEN r.seats = r.known_roles AND r.seats = s.pod_size
                THEN r.humans END AS human_count,
           CASE
             WHEN s.ended_at IS NULL THEN 'incomplete'
             WHEN s.end_reason IS NULL THEN 'unknown_end'
             WHEN s.end_reason <> 'game_over' THEN 'nonresult'
             WHEN s.reported IS NOT 1 OR s.game_over IS NOT 1 THEN 'unverified_end'
             WHEN s.pod_size IS NULL OR s.pod_size < 2 OR r.seats <> s.pod_size
                 THEN 'inconsistent_roster'
             WHEN s.winner IS NULL THEN 'completed_without_attributed_winner'
             WHEN r.winner_matches <> 1 THEN 'unmatched_winner'
             ELSE 'decided'
           END AS outcome,
           CASE WHEN s.end_reason IN (
               'game_over', 'engine_fatal', 'engine_error', 'host_ended',
               'reconnect_timeout', 'host_lost', 'stale_expired', 'abandoned'
           ) THEN s.end_reason
           WHEN s.end_reason IS NOT NULL THEN 'other'
           END AS reason
    FROM scoped s JOIN roster r ON r.game_id = s.game_id
)
"""

GAMES = CLASSIFIED + """
SELECT pod_size, human_count, hosted, outcome, reason, count(*) AS games,
       count(CASE WHEN duration_s >= 0 AND ended_at IS NOT NULL THEN 1 END)
           AS duration_samples,
       round(avg(CASE WHEN duration_s >= 0 AND ended_at IS NOT NULL
                     THEN duration_s END), 1) AS mean_duration_s
FROM classified
GROUP BY pod_size, human_count, hosted, outcome, reason
ORDER BY pod_size, human_count, hosted, outcome, reason
"""

SCORED_SEATS = CLASSIFIED + """
, scored_seats AS (
    SELECT g.pod_size, g.human_count, g.hosted,
           CASE p.is_bot WHEN 0 THEN 'human' WHEN 1 THEN 'bot' ELSE 'unknown' END AS role,
           CASE WHEN length(p.deck_fingerprint) = 64
                     AND lower(p.deck_fingerprint) NOT GLOB '*[^0-9a-f]*'
                THEN lower(p.deck_fingerprint) END AS deck_fingerprint,
           CASE WHEN p.username = g.winner THEN 1 ELSE 0 END AS won,
           CASE WHEN typeof(p.deck_name) = 'text' AND length(trim(p.deck_name)) > 0
                THEN p.deck_name END AS deck_name,
           CASE WHEN typeof(p.commander) = 'text' AND length(trim(p.commander)) > 0
                THEN p.commander END AS commander
    FROM classified g JOIN game_players p ON p.game_id = g.game_id
    WHERE g.outcome = 'decided'
)
"""

DECKS = SCORED_SEATS + """
SELECT pod_size, human_count, hosted, role, deck_fingerprint,
       count(*) AS decided_seats, sum(won) AS wins
FROM scored_seats
GROUP BY 1, 2, 3, 4, 5
ORDER BY pod_size, human_count, hosted, role, deck_fingerprint
"""

DECK_LABELS = SCORED_SEATS + """
SELECT DISTINCT pod_size, human_count, hosted, role, deck_fingerprint,
                deck_name, commander
FROM scored_seats
WHERE deck_fingerprint IS NOT NULL
  AND (deck_name IS NOT NULL OR commander IS NOT NULL)
ORDER BY pod_size, human_count, hosted, role, deck_fingerprint, deck_name, commander
"""

DECK_KEY = ("pod_size", "human_count", "hosted", "role", "deck_fingerprint")


def deck_key(row):
    return tuple(row[k] for k in DECK_KEY)


def summarize(db, since=None, until=None, *, local_labels=False):
    if since is not None and until is not None and since >= until:
        raise ValueError("since must precede until")
    args = {"since": since, "until": until}
    db.row_factory = sqlite3.Row
    games = [dict(row) for row in db.execute(GAMES, args)]
    labels = {}
    if local_labels:
        for row in db.execute(DECK_LABELS, args):
            labels.setdefault(deck_key(row), []).append({
                "deck_name": row["deck_name"],
                "commander": row["commander"],
            })
    decks = []
    unidentified = 0
    for row in db.execute(DECKS, args):
        result = dict(row)
        if result["deck_fingerprint"] is None:
            unidentified += result["decided_seats"]
            continue
        result["losses"] = result["decided_seats"] - result["wins"]
        result["win_rate"] = round(result["wins"] / result["decided_seats"], 4)
        if local_labels:
            result["local_deck_labels"] = labels.get(deck_key(result), [])
        decks.append(result)
    return {
        "scope": {
            "source": "relay",
            "engine": "Forge",
            "format": "Commander",
            "started_since": since,
            "started_before": until,
            "excludes_known_probe_accounts": True,
        },
        "games": games,
        "deck_versions": decks,
        "unidentified_decided_seats": unidentified,
    }


def summarize_events(directory, since=None, until=None, *, local_labels=False):
    """Reuse the analytics ingester without creating a persistent database."""
    files = sorted(directory.glob("events-[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].jsonl"))
    if not files:
        raise ValueError("no daily relay events")
    spec = importlib.util.spec_from_file_location(
        "ingest_events", Path(__file__).resolve().parents[1] / "ingest-events.py"
    )
    ingest = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ingest)
    ingested = partial = 0
    with closing(ingest.open_db(Path(":memory:"))) as db:
        for path in files:
            with path.open("rb") as stream:
                for raw in stream:
                    if not raw.endswith(b"\n"):
                        partial += 1
                        break
                    line = raw.rstrip(b"\r\n").decode("utf-8")
                    event = json.loads(line)
                    if not isinstance(event, dict):
                        raise ValueError("invalid relay event")
                    if event.get("event") in ("game_started", "game_ended"):
                        if not event.get("game_id") or not event.get("ts"):
                            raise ValueError("missing game event identity")
                        ingested += ingest.ingest_line(db, line)
        report = summarize(db, since, until, local_labels=local_labels)
    report["input"] = {
        "kind": "relay_daily_events",
        "files": len(files),
        "unique_match_events": ingested,
        "files_with_partial_tail": partial,
    }
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--db", type=Path, help="existing analytics events.db")
    source.add_argument("--events-dir", type=Path, help="local relay daily JSONL directory")
    parser.add_argument("--since", type=datetime.date.fromisoformat, help="inclusive UTC date")
    parser.add_argument("--until", type=datetime.date.fromisoformat, help="exclusive UTC date")
    parser.add_argument("--local-labels", action="store_true",
                        help="include private deck names/commanders from decided seats; local use only")
    args = parser.parse_args()
    since = args.since.isoformat() if args.since else None
    until = args.until.isoformat() if args.until else None
    try:
        if args.events_dir is not None:
            report = summarize_events(args.events_dir, since, until, local_labels=args.local_labels)
        else:
            # Keep all queries in one read snapshot. Do not initialize or migrate the database.
            with closing(sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)) as db:
                db.execute("PRAGMA query_only=ON")
                db.execute("BEGIN")
                report = summarize(db, since, until, local_labels=args.local_labels)
    except (sqlite3.Error, ValueError, OSError, TypeError, AttributeError):
        parser.exit(2, "Cannot read report: check input, analytics schema and date range.\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
