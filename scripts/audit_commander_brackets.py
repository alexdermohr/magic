#!/usr/bin/env python3
"""Dated Commander card-list audit; never asserts full B3 compliance.

Counts official Game Changers and their Permanent Fast Mana subset, separately
checks named format bans, and reuses the repository's structural validator.
Historical lists are observed against today's policy, not rewritten or
retroactively declared illegal. Oracle/color identity, companion and group
bans, combos, extra-turn intent, mass land denial and actual power need
additional evidence. Offline mode is read-only; opt-in --online collects and
updates hash-bound evidence. Usage: python3 scripts/audit_commander_brackets.py --summary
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
    parser.add_argument("--online", choices=("oracle", "combos", "report"), help="opt-in incremental online evidence collection")
    parser.add_argument("--limit", type=int, default=8, help="maximum batches (oracle) or distinct lists (combos) per invocation")
    args = parser.parse_args()
    if args.online:
        return online_main(args.root.resolve(), args.online, args.limit)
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



# Optional evidence collection. The offline checks above remain network-free.
# Evidence is append-only by name/list hash, so unchanged lists are not queried twice.
import concurrent.futures
import datetime
import re
import time
import urllib.request

EXTRA_TURN = re.compile(r"\b(?:extra|additional|another) turns?\b", re.I)
LAND_WORD = re.compile(r"\blands?\b", re.I)
DENIAL_WORD = re.compile(r"\b(?:destroy|exile|sacrifice|return|untap|can't|cannot|lose|instead)\b", re.I)
LAND_DENIAL_NAMES = frozenset(map(card_key, (
    "Armageddon", "Ravages of War", "Ruination", "Blood Moon", "Magus of the Moon",
    "Winter Orb", "Static Orb", "Stasis", "Contamination", "Mana Vortex",
    "Hokori, Dust Drinker", "Back to Basics", "Rising Waters", "Root Maze",
    "Tectonic Break", "Price of Glory", "Vorinclex, Voice of Hunger", "Keldon Firebombers",
    "Sunder", "Jokulhaups", "Obliterate", "Catastrophe", "Wildfire", "Destructive Force",
    "Decree of Annihilation", "Worldfire", "Boom // Bust", "Numot, the Devastator",
    "Terastodon", "Sylvan Primordial", "Strip Mine", "Wasteland", "Ghost Quarter",
    "Field of Ruin", "Demolition Field", "Dust Bowl", "Bend or Break", "From the Ashes",
)))


def scan_oracle(name: str, text: str) -> dict:
    """Conservative candidate detection, not an intent/legality judgment."""
    lines = text.splitlines()
    extra = [line for line in lines if EXTRA_TURN.search(line)]
    land = [line for line in lines if LAND_WORD.search(line) and DENIAL_WORD.search(line)]
    broad = [line for line in lines if re.search(
        r"\b(?:destroy|exile|return|sacrifice)\b.{0,75}\b(?:noncreature |target |all |each |other )?permanents?\b",
        line, re.I) and not re.search(r"\bnonland permanents?\b", line, re.I)]
    return {"extra_turn_text": extra, "land_interaction_text": land,
            "broad_permanent_text": broad, "named_land_denial_candidate": card_key(name) in LAND_DENIAL_NAMES}


def entries_for(path: Path) -> tuple[list[dict], list[dict]]:
    lines = path.read_text(encoding="utf-8").splitlines()
    cards = [{"card": m[2], "quantity": int(m[1])} for line in lines if (m := CARD.fullmatch(line))]
    n = sum(bool(CARD.fullmatch(line)) for line in lines[:lines.index("Deck")]) if "Deck" in lines else 1
    if n not in (1, 2):
        raise ValueError(f"{path}: unsupported commander count {n}")
    # Repeated basic lines are equivalent to one quantity entry.
    def combine(items):
        merged = {}
        for item in items:
            key = item["card"]
            merged[key] = merged.get(key, 0) + item["quantity"]
        return [{"card": name, "quantity": count} for name, count in merged.items()]
    return combine(cards[:n]), combine(cards[n:])


def http_json(url: str, body: dict) -> tuple[dict, str]:
    req = urllib.request.Request(url, json.dumps(body).encode("utf-8"), {
        "User-Agent": "magic-deck-audit/1.0", "Accept": "application/json",
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=12) as res:
        raw = res.read()
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def evidence_save(path: Path, evidence: dict) -> None:
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(evidence, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def audit_inventory(root: Path) -> tuple[dict, dict]:
    paths = sorted([*root.glob("decks/*/current.txt"), *root.glob("decks/*/versions/*.txt")])
    lists, names = {}, {}
    for path in paths:
        raw = path.read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        commanders, main = entries_for(path)
        key = lists.setdefault(digest, {"paths": [], "commanders": commanders, "main": main})
        if key["commanders"] != commanders or key["main"] != main:
            raise ValueError("identical bytes resolved inconsistently")
        key["paths"].append(str(path.relative_to(root)))
        for item in commanders + main:
            front = item["card"].split(" // ", 1)[0].strip()
            names.setdefault(card_key(front), front)
    return lists, names


def compact_card(card: dict) -> dict:
    text = card.get("oracle_text") or "\n".join(face.get("oracle_text", "") for face in card.get("card_faces", []))
    type_line = card.get("type_line", "")
    return {
        "name": card["name"], "oracle_id": card.get("oracle_id"),
        "identity": card.get("color_identity"), "legal": card["legalities"]["commander"],
        "released_at": card.get("released_at"), "games": card.get("games"),
        "type_line": type_line, "layout": card.get("layout"),
        "commander_candidate": (("Legendary" in type_line.split(" // ")[0] and "Creature" in type_line.split(" // ")[0])
                                or bool(re.search(r"\bcan be your commander\b", text, re.I))),
        "partner": bool(re.search(r"^Partner(?:\s*\(|$)", text, re.M | re.I)),
        "oracle_text_sha256": hashlib.sha256(text.encode()).hexdigest(),
        **scan_oracle(card["name"], text),
    }


def online_oracle_batch(evidence: dict, names: dict, batches: int) -> None:
    pending = sorted(set(names) - set(evidence["cards"]))
    for i in range(0, min(len(pending), 75 * batches), 75):
        group = pending[i:i+75]
        try:
            response, digest = http_json("https://api.scryfall.com/cards/collection",
                                         {"identifiers": [{"name": names[k]} for k in group]})
            indexed = {}
            for card in response["data"]:
                for spelling in [card["name"], *(f["name"] for f in card.get("card_faces", []))]:
                    indexed.setdefault(card_key(spelling), {})[card.get("oracle_id") or card["id"]] = card
            for key in group:
                candidates = indexed.get(key, {})
                if len(candidates) != 1:
                    evidence["oracle_errors"][key] = {"name": names[key], "match_count": len(candidates), "response_sha256": digest}
                    continue
                card = next(iter(candidates.values()))
                record = compact_card(card)
                record["response_sha256"] = digest
                evidence["cards"][key] = record
                evidence["oracle_errors"].pop(key, None)
            evidence["oracle_batches"].append({"at": utc_now(), "names": [names[k] for k in group],
                                                "response_sha256": digest, "not_found": response.get("not_found", [])})
        except Exception as exc:
            evidence["oracle_batches"].append({"at": utc_now(), "names": [names[k] for k in group], "error": repr(exc)})
            break
        time.sleep(0.15)


def spellbook_list(item: dict) -> dict:
    response, digest = http_json("https://backend.commanderspellbook.com/find-my-combos",
                                 {"commanders": item["commanders"], "main": item["main"]})
    if response.get("next") is not None:
        raise ValueError("paginated included results: incomplete")
    result = response["results"]
    if not isinstance(result["included"], list):
        raise ValueError("invalid included result")
    included = []
    for combo in result["included"]:
        uses = [{"name": u["card"]["name"], "quantity": u["quantity"]} for u in combo["uses"]]
        requires = [{"name": u["template"]["name"], "quantity": u["quantity"]} for u in combo.get("requires", [])]
        if "--" in combo["id"] and not requires:
            raise ValueError(f"template combo {combo['id']} missing requirements")
        count = sum(u["quantity"] for u in uses + requires)
        if count < 1:
            raise ValueError("invalid combo card count")
        included.append({
            "id": combo["id"], "uses": uses, "requires": requires, "card_count": count,
            "produces": [p["feature"]["name"] for p in combo["produces"]],
            "easy": combo.get("easyPrerequisites"), "notable": combo.get("notablePrerequisites"),
        })
    return {"at": utc_now(), "response_sha256": digest, "identity": result["identity"],
            "included": included, "included_by_changing_commanders": len(result.get("includedByChangingCommanders", []))}


def online_combo_batch(evidence: dict, lists: dict, limit: int) -> None:
    # Current lists first; previous evidence deduped by exact file bytes.
    pending = sorted(set(lists) - set(evidence["combos"]),
                     key=lambda key: (not any(p.endswith("/current.txt") for p in lists[key]["paths"]), lists[key]["paths"][0]))
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = {}
        for key in pending[:limit]:
            futures[executor.submit(spellbook_list, lists[key])] = key
            time.sleep(0.25)
        for future in concurrent.futures.as_completed(futures):
            key = futures[future]
            try:
                evidence["combos"][key] = future.result()
                evidence["combo_errors"].pop(key, None)
            except Exception as exc:
                evidence["combo_errors"][key] = {"at": utc_now(), "error": repr(exc)}


def online_report(evidence: dict, lists: dict, policy: dict) -> list[dict]:
    rows = []
    unbanned = set(map(card_key, policy["unbanned"]))
    banned = set(map(card_key, policy["named_format_bans"]))
    for digest, item in sorted(lists.items(), key=lambda x:x[1]["paths"][0]):
        keys = [card_key(c["card"]) for c in item["commanders"] + item["main"]]
        ck = [card_key(c["card"]) for c in item["commanders"]]
        missing = [k for k in keys if k not in evidence["cards"]]
        cards = [evidence["cards"][k] for k in dict.fromkeys(keys) if k in evidence["cards"]]
        commanders = [evidence["cards"][k] for k in ck if k in evidence["cards"]]
        identity = set().union(*(set(c["identity"] or []) for c in commanders))
        problems = []
        if len(commanders) == len(ck):
            if any(not c["commander_candidate"] for c in commanders):
                problems.append("commander_eligibility")
            if len(commanders) == 2 and not all(c["partner"] for c in commanders):
                problems.append("partner_eligibility")
        for card in cards:
            key = card_key(card["name"])
            if key in banned or (card["legal"] != "legal" and key not in unbanned):
                problems.append("legality:" + card["name"] + ":" + card["legal"])
            if card["identity"] is None or (len(commanders)==len(ck) and not set(card["identity"]) <= identity):
                problems.append("color_identity:" + card["name"])
            if "paper" not in (card["games"] or []) and not card.get("paper_print_verified"):
                problems.append("paper_printing:" + card["name"])
            if card.get("released_at") and card["released_at"] > policy["effective_date"] and not card.get("paper_print_verified"):
                # Latest printing can be future-dated; do not conclude the card is unreleased.
                problems.append("printing_date_review:" + card["name"])
        combo = evidence["combos"].get(digest)
        if combo and len(commanders)==len(ck) and set(combo["identity"]) != identity and not (combo["identity"] == "C" and not identity):
            problems.append("spellbook_identity_mismatch:" + combo["identity"])
        counts = assess_names([c["card"] for c in item["commanders"] + item["main"]], policy)
        rows.append({"sha256": digest, "paths": item["paths"], "commander_identity": sorted(identity),
                     **{k: counts[k] for k in ("game_changers", "permanent_fast_mana", "b3_gc_conflicts", "named_format_bans")},
                     "missing_oracle": missing, "oracle_problems": sorted(set(problems)),
                     "extra_turn_cards": sorted(c["name"] for c in cards if c["extra_turn_text"]),
                     "land_review_cards": sorted(c["name"] for c in cards if c["land_interaction_text"] or c["named_land_denial_candidate"] or c["broad_permanent_text"]),
                     "combo_status": "queried" if combo else "missing",
                     "two_card_combo_ids": [c["id"] for c in combo["included"] if c["card_count"] <= 2] if combo else [],
                     "other_combo_ids": [c["id"] for c in combo["included"] if c["card_count"] > 2] if combo else []})
    return rows


def online_main(root: Path, phase: str, limit: int) -> int:
    if limit < 1:
        raise ValueError("positive batch limit required")
    lists, names = audit_inventory(root)
    path = root / "decks/commander-2026-12-14-evidence.json"
    if path.exists():
        evidence = json.loads(path.read_text(encoding="utf-8"))
    else:
        evidence = {"schema": 1, "policy_sha256": hashlib.sha256(POLICY_PATH.read_bytes()).hexdigest(),
                    "sources": {"oracle": "https://api.scryfall.com/cards/collection",
                                "combos": "https://backend.commanderspellbook.com/find-my-combos"},
                    "cards": {}, "oracle_batches": [], "oracle_errors": {},
                    "combos": {}, "combo_errors": {}}
    if evidence["policy_sha256"] != hashlib.sha256(POLICY_PATH.read_bytes()).hexdigest():
        raise ValueError("policy changed; existing evidence bound to another policy")
    if phase == "oracle":
        online_oracle_batch(evidence, names, limit)
    elif phase == "combos":
        online_combo_batch(evidence, lists, limit)
    rows = online_report(evidence, lists, load_policy())
    evidence["lists"] = rows
    evidence_save(path, evidence)
    current = [r for r in rows if any(p.endswith("/current.txt") for p in r["paths"])]
    print(json.dumps({"paths":sum(len(r["paths"]) for r in rows), "distinct_lists":len(rows),
         "oracle_names_total":len(names),"oracle_names_resolved":len(set(names)&set(evidence["cards"])),
         "oracle_errors":len(evidence["oracle_errors"]),
         "combo_lists_queried":sum(r["combo_status"]=="queried" for r in rows),
         "combo_errors":len(evidence["combo_errors"]),
         "current_combo_queried":sum(r["combo_status"]=="queried" for r in current),
         "current_two_card_findings":[{"paths":r["paths"],"ids":r["two_card_combo_ids"]} for r in current if r["two_card_combo_ids"]],
         "current_extra_turn_findings":[{"paths":r["paths"],"cards":r["extra_turn_cards"]} for r in current if r["extra_turn_cards"]],
         "current_oracle_problem_lists":sum(bool(r["oracle_problems"] or r["missing_oracle"]) for r in current)},ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
