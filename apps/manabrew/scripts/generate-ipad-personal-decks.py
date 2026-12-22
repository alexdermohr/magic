#!/usr/bin/env python3
import argparse
from collections import Counter
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

repo_root = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(repo_root / "scripts"))
from validate_decks import validate_list, normalized_name

parser = argparse.ArgumentParser(description="Export validated repository Commander decks for Manabrew")
parser.add_argument("source", nargs="?", type=Path, default=repo_root)
parser.add_argument("dest", nargs="?", type=Path, default=Path("dist/personal-decks.json"))
parser.add_argument("cache", nargs="?", type=Path,
                    default=Path.home() / ".cache/manabrew-ipad-scryfall-cards.json")
parser.add_argument("--refresh-card-data", action="store_true",
                    help="Revalidate every used printing against Scryfall, preserving printing IDs")
args = parser.parse_args()
source, dest, cache_path = (p.resolve() for p in (args.source, args.dest, args.cache))
if dest == cache_path:
    parser.error("Destination and card cache must be different files")
prefix = uuid.uuid5(uuid.NAMESPACE_URL, "https://github.com/alexdermohr/magic")
basic_types = {"Basic", "Legendary", "Snow", "World", "Ongoing"}
name_pattern = re.compile(r"^(\d+)\s+(.+)$")
headers = {
    "Accept": "application/json",
    "User-Agent": "Manabrew-iPad-PersonalDeckLoader/1.0 (local personal MTG decks)",
    "Content-Type": "application/json",
}
cache_path.parent.mkdir(parents=True, exist_ok=True)
cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}

def api(path, body=None):
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    req = urllib.request.Request("https://api.scryfall.com" + path, data=data, headers=headers, method="POST" if data else "GET")
    for attempt in range(7):
        try:
            with urllib.request.urlopen(req, timeout=55) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as err:
            if err.code not in (429, 502, 503, 504):
                raise RuntimeError(f"HTTP {err.code}: {path} {err.read(500).decode(errors='replace')}") from err
        except (TimeoutError, urllib.error.URLError):
            pass
        time.sleep(min(20, 2 ** attempt))
    raise RuntimeError("Scryfall unavailable: " + path)

def atomic_json(path, value, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    # No partial deck package is visible if validation or writing fails.
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                     prefix=f".{path.name}.", delete=False) as handle:
        temporary = Path(handle.name)
        try:
            json.dump(value, handle, ensure_ascii=False, separators=(",", ":"))
            handle.write("\n")
            handle.flush()
            os.fchmod(handle.fileno(), mode)
            handle.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)

def save_cache():
    atomic_json(cache_path, cache)

def card_key(name):
    return normalized_name(name.split(" // ")[0])

def matches_name(requested, card):
    # A full split/DFC name must match both faces; a front-only import is valid.
    actual = card.get("name", "")
    return normalized_name(requested) == normalized_name(actual) or (
        " // " not in requested and normalized_name(requested) == card_key(actual)
    )

def read_list(path):
    section = "main"
    contents = []
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.lower() in ("commander", "commanders"):
            section = "commanders"
            continue
        if line.lower() in ("deck", "main", "mainboard"):
            section = "main"
            continue
        match = name_pattern.match(line)
        if not match:
            raise ValueError(f"{path}: unrecognized line: {line}")
        count, name = int(match[1]), match[2]
        if count < 1:
            raise ValueError(f"{path}: invalid count")
        contents.append({"name": name, "count": count, "section": section})
    if sum(x["count"] for x in contents) != 100:
        raise ValueError(f"{path}: Commander list must contain exactly 100 cards")
    if not any(x["section"] == "commanders" for x in contents):
        contents[0]["section"] = "commanders"
    return contents

decks = []
wanted = {}
for path in sorted((source / "decks").glob("*/current.txt")):
    validate_list(path)
    contents = read_list(path)
    for entry in contents:
        wanted.setdefault(card_key(entry["name"]), entry["name"].split(" // ")[0])
    if sum(x["count"] for x in contents if x["section"] == "commanders") not in (1, 2):
        raise ValueError(f"{path}: not 1/2 commanders")
    decks.append((path, contents))

if not decks:
    raise ValueError(f"{source}: no active Commander decks")

names = [(key, name) for key, name in sorted(wanted.items())
         if args.refresh_card_data or key not in cache]
print("Decks:", len(decks), "distinct cards:", len(wanted), "to resolve:", len(names),
      "fresh validation:", args.refresh_card_data, flush=True)
for start in range(0, len(names), 75):
    batch = names[start:start + 75]
    identifiers = [
        {"id": cache[key]["id"]} if key in cache and cache[key].get("id") else {"name": name}
        for key, name in batch
    ]
    answer = api("/cards/collection", {"identifiers": identifiers})
    by_id = {card["id"]: card for card in answer.get("data", [])}
    by_name = {card_key(card["name"]): card for card in answer.get("data", [])}
    for (key, name), identifier in zip(batch, identifiers):
        found = (by_id.get(identifier["id"]) if "id" in identifier else by_name.get(key))
        if found is None or not matches_name(name, found):
            raise ValueError(f"Unresolved exact card: {name} ({identifier})")
        cache[key] = found
    print("Resolved batch", min(start + 75, len(names)), "/", len(names), flush=True)
    time.sleep(0.16)

def validate_card_data(path, entries):
    commanders = [entry for entry in entries if entry["section"] == "commanders"]
    colors = set()
    for entry in commanders:
        card = cache[card_key(entry["name"])]
        colors.update(card["color_identity"])
    game_changers = set()
    for entry in entries:
        name = entry["name"]
        card = cache[card_key(name)]
        if not matches_name(name, card):
            raise ValueError(f"{path}: {name!r} resolved to a different card: {card.get('name')!r}")
        legality = card.get("legalities", {}).get("commander")
        if legality != "legal":
            raise ValueError(f"{path}: {name} has Commander legality {legality!r}")
        identity = set(card["color_identity"])
        if not identity <= colors:
            raise ValueError(f"{path}: {name} is outside commander color identity {sorted(colors)}")
        if not isinstance(card.get("game_changer"), bool):
            raise ValueError(f"{path}: missing Game Changer status for {name}; refresh card data")
        if card["game_changer"]:
            game_changers.add(card_key(card["name"]))
    # The collection convention is Bracket 3, not an assertion that card counts
    # alone prove bracket suitability. Explicit higher-bracket decks remain possible.
    print(f"{path.parent.name}: {len(game_changers)} Game Changers"
          + (" (exceeds default Bracket 3 cap)" if len(game_changers) > 3 else ""),
          flush=True)

for path, entries in decks:
    validate_card_data(path, entries)
if names:
    save_cache()

def parse_type(sc):
    text = (sc.get("type_line") or sc.get("card_faces", [{}])[0].get("type_line") or "").split("//")[0]
    major, _, minor = text.partition("—")
    major_tokens = major.split()
    return [p for p in major_tokens if p not in basic_types], minor.split(), [p for p in major_tokens if p in basic_types]

def backface(sc):
    faces = sc.get("card_faces") or []
    if len(faces) < 2 or not faces[1].get("image_uris"):
        return None
    back = faces[1]
    return {
        "name": back["name"], "manaCost": back.get("mana_cost", ""),
        "typeLine": back.get("type_line", ""), "oracleText": back.get("oracle_text", ""),
        "power": back.get("power"), "toughness": back.get("toughness"),
        "uris": {k: v for k, v in back["image_uris"].items() if k in ("normal", "large", "small", "png", "art_crop", "border_crop")},
    }

def deck_card(source_slug, name, nth):
    sc = cache[card_key(name)]
    front = (sc.get("card_faces") or [{}])[0]
    uris = sc.get("image_uris") or front.get("image_uris")
    if not uris:
        raise ValueError("Card has no image metadata: " + name)
    types, subtypes, supertypes = parse_type(sc)
    identity = {
        "id": str(uuid.uuid5(prefix, f"{source_slug}:{name}:{nth}")),
        "name": sc["name"].split(" // ")[0], "setCode": sc["set"],
        "cardNumber": sc["collector_number"],
    }
    obj = {
        "identity": identity,
        "color": "".join(sc.get("colors") if sc.get("colors") is not None else front.get("colors", [])),
        "colorIdentity": sc.get("color_identity", []),
        "manaCost": sc.get("mana_cost") or front.get("mana_cost", ""),
        "cmc": sc.get("cmc", 0),
        "types": types, "subtypes": subtypes, "supertypes": supertypes,
        "text": sc.get("oracle_text") or front.get("oracle_text", ""),
        "uris": {k: v for k, v in uris.items() if k in ("normal", "large", "small", "art_crop")},
        "imageLanguage": sc.get("lang", "en"), "layout": sc.get("layout", "normal"),
        "allParts": [{"name": x["name"], "component": x.get("component", "")} for x in sc.get("all_parts", [])],
    }
    if sc.get("power") or front.get("power"):
        obj["power"] = sc.get("power") or front.get("power")
    if sc.get("toughness") or front.get("toughness"):
        obj["toughness"] = sc.get("toughness") or front.get("toughness")
    back = backface(sc)
    if back:
        obj["backFace"] = back
        obj["isDoubleFaced"] = True
    return obj

archived_lists = {}
for path, _ in decks:
    archived_lists[path] = []
    for version in sorted((path.parent / "versions").glob("*.txt")):
        try:
            archived_lists[path].append(read_list(version))
        except ValueError as error:
            print("Skipped archived list:", error, flush=True)

# Not saved to the cache: prepare-ipad-card-art.py packages images for every cached card.
archived_cards = {}
missing = sorted({entry["name"].split(" // ")[0] for lists in archived_lists.values()
                  for entries in lists for entry in entries if card_key(entry["name"]) not in cache})
for start in range(0, len(missing), 75):
    answer = api("/cards/collection", {"identifiers": [{"name": name} for name in missing[start:start + 75]]})
    archived_cards.update({card_key(card["name"]): card for card in answer.get("data", [])})
    time.sleep(0.16)

def previous_lists(path):
    # deckListHash in src/lib/deckStorageCodec.ts must produce the same hash.
    known = {**archived_cards, **cache}
    hashes = set()
    for entries in archived_lists[path]:
        if any(card_key(entry["name"]) not in known for entry in entries):
            continue
        lines = []
        for entry in entries:
            card = known[card_key(entry["name"])]
            section = "commanders" if entry["section"] == "commanders" else "cards"
            line = "\t".join((section, card["name"].split(" // ")[0], card["set"], card["collector_number"]))
            lines.extend([line] * entry["count"])
        payload = json.dumps(sorted(lines, key=lambda line: line.encode("utf-16-be")),
                             ensure_ascii=False, separators=(",", ":"))
        hashes.add(hashlib.sha256(payload.encode()).hexdigest())
    return sorted(hashes)

result = []
for path, entries in decks:
    slug = path.parent.name
    commander = []
    main = []
    index = 0
    for entry in entries:
        for _ in range(entry["count"]):
            card = deck_card(slug, entry["name"], index)
            index += 1
            (commander if entry["section"] == "commanders" else main).append(card)
    name = " / ".join(x["identity"]["name"] for x in commander)
    deck = {
        "name": name, "description": "Eigene Commander-Deckliste aus alexdermohr/magic · Bracket 3",
        "format": "commander", "cards": main, "commanders": commander, "sideboard": [],
        "coverCardName": commander[0]["identity"]["name"], "draft": False,
    }
    source_hash = hashlib.sha256(path.read_bytes()).hexdigest()
    result.append({
        "id": "github:alexdermohr/magic:" + slug, "deck": deck,
        "savedAt": 1793592000000, "sourceHash": source_hash,
        "slug": slug, "previousLists": previous_lists(path),
    })
    if len(main) + len(commander) != 100:
        raise ValueError(slug + ": erroneous assembled count")

# Different repository decks may have the same commander. Preserve the stable
# slug-based ID and distinguish their displayed names so neither is hidden by
# the lobby's name-based duplicate guard.
name_counts = Counter(normalized_name(entry["deck"]["name"]) for entry in result)
for entry in result:
    name = entry["deck"]["name"]
    if name_counts[normalized_name(name)] > 1:
        entry["deck"]["name"] = f"{name} [{entry['slug']}]"

data = {"source": "https://github.com/alexdermohr/magic", "revision": subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip(), "decks": result}
atomic_json(dest, data, mode=0o644)
print("WRITTEN", str(dest), "decks", len(result), "bytes", dest.stat().st_size, "per-card average", round(dest.stat().st_size / (len(result) * 100)), flush=True)
