#!/usr/bin/env python3
"""Read-only, dated Commander card-list audit; never asserts full B3 compliance.

Counts official Game Changers and their Permanent Fast Mana subset, separately
checks named format bans, and reuses the repository's structural validator.
Historical lists are observed against today's policy, not rewritten or
retroactively declared illegal. Oracle/color identity, companion and group
bans, combos, extra-turn intent, mass land denial and actual power need
additional evidence. Usage: python3 scripts/audit_commander_brackets.py --summary
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from validate_decks import CARD, NAME_ALIASES, normalized_name, validate_list, DeckValidationError

POLICY_PATH = Path(__file__).with_name("commander-policy-2026-12-14.json")


def card_key(name: str) -> str:
    key = normalized_name(name.split(" // ", 1)[0].strip().replace("’", "'"))
    return NAME_ALIASES.get(key, key)


def load_policy(path: Path = POLICY_PATH) -> dict:
    policy = json.loads(path.read_text(encoding="utf-8"))
    categories = policy["categories"]
    keys = [card_key(name) for cards in categories.values() for name in cards]
    if len(keys) != len(set(keys)):
        raise ValueError("duplicate Game Changer identity across categories")
    if set(policy["brackets"]) != set("12345"):
        raise ValueError("missing bracket")
    bans = {card_key(name) for name in policy["named_format_bans"]}
    if bans.intersection(map(card_key, policy["unbanned"])):
        raise ValueError("unban contradicts named format ban")
    return policy


def fits_limit(count: int, limit: int | None) -> bool:
    return limit is None or count <= limit


def count_compatible_bracket(game_changers: int, fast_mana: int, policy: dict) -> int:
    """Minimum numeric bracket by GC counts alone, not a power estimate."""
    for bracket in range(1, 6):
        limits = policy["brackets"][str(bracket)]
        if (fits_limit(game_changers, limits["max_game_changers"])
                and fits_limit(fast_mana, limits["max_permanent_fast_mana"])):
            return bracket
    raise ValueError("policy has no compatible bracket")


def assess_names(names: list[str], policy: dict) -> dict:
    keys = set(map(card_key, names))
    categories = {
        category: sorted(name for name in cards if card_key(name) in keys)
        for category, cards in policy["categories"].items()
    }
    game_changers = sum(map(len, categories.values()))
    fast_mana = len(categories["permanent_fast_mana"])
    named_bans = sorted(name for name in policy["named_format_bans"] if card_key(name) in keys)
    b3 = policy["brackets"]["3"]
    reasons = []
    if not fits_limit(game_changers, b3["max_game_changers"]):
        reasons.append("game_changer_budget")
    if not fits_limit(fast_mana, b3["max_permanent_fast_mana"]):
        reasons.append("permanent_fast_mana")
    return {
        "game_changers": game_changers,
        "permanent_fast_mana": fast_mana,
        "categories": categories,
        "minimum_by_gc_counts_only": count_compatible_bracket(game_changers, fast_mana, policy),
        "b3_gc_conflicts": reasons,
        "named_format_bans": named_bans,
        "companion_only_ban_candidates": sorted(
            name for name in policy["companion_only_bans"] if card_key(name) in keys
        ),
        "unbanned_present": sorted(name for name in policy["unbanned"] if card_key(name) in keys),
        "removed_gc_present": sorted(
            name for name in policy["removed_game_changers"] if card_key(name) in keys
        ),
    }


def audit_list(path: Path, root: Path, policy: dict) -> dict:
    raw = path.read_bytes()
    names, unparsed = [], []
    for line_no, line in enumerate(raw.decode("utf-8").splitlines(), 1):
        if not line.strip() or line in {"Commander", "Deck"}:
            continue
        match = CARD.fullmatch(line)
        if match and match.group(2) == match.group(2).strip():
            names.append(match.group(2))
        else:
            unparsed.append({"line": line_no, "text": line})
    structural_error = None
    try:
        validate_list(path)
    except DeckValidationError as exc:
        structural_error = str(exc).replace(str(root) + "/", "")
    result = assess_names(names, policy)
    return {
        "path": str(path.relative_to(root)),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "kind": "current" if path.name == "current.txt" else "historical",
        "unparsed_lines": unparsed,
        "structural_error": structural_error,
        **result,
    }


def audit_repository(root: Path, policy: dict) -> list[dict]:
    paths = sorted([*root.glob("decks/*/current.txt"), *root.glob("decks/*/versions/*.txt")])
    if not paths:
        raise ValueError("no deck lists found")
    if any(path.is_symlink() or not path.is_file() for path in paths):
        raise ValueError("deck list must be a regular file")
    return [audit_list(path, root, policy) for path in paths]


def summarize(rows: list[dict]) -> dict:
    return {
        "files": len(rows),
        "with_permanent_fast_mana": sum(row["permanent_fast_mana"] > 0 for row in rows),
        "over_b3_gc_budget": sum("game_changer_budget" in row["b3_gc_conflicts"] for row in rows),
        "with_b3_gc_conflict": sum(bool(row["b3_gc_conflicts"]) for row in rows),
        "with_named_bans": sum(bool(row["named_format_bans"]) for row in rows),
        "with_unparsed_lines": sum(bool(row["unparsed_lines"]) for row in rows),
        "with_structural_error": sum(row["structural_error"] is not None for row in rows),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--summary", action="store_true", help="omit per-list details")
    args = parser.parse_args()
    policy = load_policy()
    rows = audit_repository(args.root.resolve(), policy)
    output = {
        "effective_date": policy["effective_date"],
        "policy_sha256": hashlib.sha256(POLICY_PATH.read_bytes()).hexdigest(),
        "scope": "card-name GC limits, named format bans and offline structural checks only",
        "not_checked": [
            "full Oracle legality and color identity",
            "companion role and format ban groups",
            "concrete combos and intent",
            "planned multiple extra turns and mass land denial",
            "power and play experience",
        ],
        "current": summarize([row for row in rows if row["kind"] == "current"]),
        "historical": summarize([row for row in rows if row["kind"] == "historical"]),
    }
    if not args.summary:
        output["lists"] = rows
    print(json.dumps(output, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
