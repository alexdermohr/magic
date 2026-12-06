#!/usr/bin/env python3
"""Build a separate deck-only PWA candidate from an existing verified dist.

No engine/web compilation, live directory modification, or service activation.
The existing manifest and installer remain the sole release/update protocol.
"""
import argparse
import hashlib
import json
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
REPO = SCRIPTS.parents[2]


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def manifest(root):
    data = json.loads((root / "offline-assets.json").read_text())
    version = json.loads((root / "offline-version.json").read_text())["version"]
    if version != data["version"]:
        raise ValueError(f"{root}: inconsistent offline release version")
    entries = {}
    for entry in data["files"]:
        url = entry["url"]
        if not url.startswith("/") or ".." in Path(url).parts or url in entries:
            raise ValueError(f"{root}: invalid manifest path {url}")
        path = root / url.lstrip("/")
        if (not path.is_file() or path.is_symlink() or
                path.stat().st_size != entry["bytes"] or digest(path) != entry["sha256"]):
            raise ValueError(f"{root}: offline asset differs from manifest: {url}")
        entries[url] = entry
    for required in ("/personal-decks.json", "/index.html", "/offline-sw.js", "/offline-setup.html"):
        if required not in entries:
            raise ValueError(f"{root}: required offline asset missing: {required}")
    return data["version"], entries


def run(*argv):
    subprocess.run(argv, check=True, stdout=sys.stderr)


def source_snapshot(source):
    if subprocess.check_output(
        ["git", "-C", str(source), "status", "--porcelain", "--untracked-files=all", "--", "decks"],
        text=True,
    ).strip():
        raise ValueError("Deck sources must be committed before building a release")
    revision = subprocess.check_output(
        ["git", "-C", str(source), "rev-parse", "HEAD"], text=True
    ).strip()
    tracked = subprocess.check_output(
        ["git", "-C", str(source), "ls-files", "-z", "--", "decks/*/current.txt"]
    ).decode().split("\0")
    tracked = {name for name in tracked if len(Path(name).parts) == 3}
    paths = sorted((source / "decks").glob("*/current.txt"))
    if not paths or {str(path.relative_to(source)) for path in paths} != tracked:
        raise ValueError("Active deck sources must be nonempty and exactly Git-tracked")
    if any(not path.is_file() or path.is_symlink() or path.parent.is_symlink() for path in paths):
        raise ValueError("Active deck sources must be regular files")
    return revision, {path.parent.name: digest(path) for path in paths}


def exported_hashes(data):
    hashes = {}
    for entry in data["decks"]:
        slug, sha = entry["slug"], entry["sourceHash"]
        if not isinstance(slug, str) or not slug or slug in hashes or not isinstance(sha, str) or not re.fullmatch(r"[a-f0-9]{64}", sha):
            raise ValueError("Invalid or duplicate exported deck identity")
        hashes[slug] = sha
    return hashes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_dist", type=Path)
    parser.add_argument("candidate_dist", type=Path)
    parser.add_argument("--source", type=Path, default=REPO)
    parser.add_argument("--cache", type=Path,
                        default=Path.home() / ".cache/manabrew-ipad-scryfall-cards.json")
    parser.add_argument("--if-changed", action="store_true",
                        help="Skip a build when all published deck source hashes match the committed lists")
    parser.add_argument("--cached-card-data", action="store_true",
                        help="Use cached legality metadata for an isolated/offline test, not a fresh validation")
    args = parser.parse_args()
    base, candidate, source, cache = (p.resolve() for p in
                                     (args.base_dist, args.candidate_dist, args.source, args.cache))
    if candidate.exists() or candidate.is_relative_to(base) or base.is_relative_to(candidate):
        parser.error("Candidate must be a separate, nonexistent directory")
    if not candidate.parent.is_dir():
        parser.error("Candidate parent must already exist")
    if any(path.is_symlink() for path in base.rglob("*")):
        raise ValueError("Base release must not contain symlinks")

    old_version, old_entries = manifest(base)
    revision, source_hashes = source_snapshot(source)
    if args.if_changed:
        old_data = json.loads((base / "personal-decks.json").read_text())
        if exported_hashes(old_data) == source_hashes:
            if source_snapshot(source) != (revision, source_hashes):
                raise ValueError("Deck source revision changed during check")
            print(json.dumps({"status": "unchanged", "baseVersion": old_version,
                              "version": old_version, "revision": revision,
                              "decks": len(source_hashes), "freshCardData": False,
                              "candidate": None}), flush=True)
            return

    with tempfile.TemporaryDirectory(prefix=".manabrew-decks-", dir=candidate.parent) as temp:
        stage = Path(temp) / "dist"
        stage_cache = Path(temp) / "cards.json"
        if cache.exists():
            shutil.copyfile(cache, stage_cache)
        # Reflinks are copy-on-write, not hardlinks. Never touch the base.
        run("cp", "-a", "--reflink=auto", str(base), str(stage))
        for directory in [stage, *[p for p in stage.rglob("*") if p.is_dir()]]:
            directory.chmod(directory.stat().st_mode | stat.S_IWUSR)
        command = [sys.executable, str(SCRIPTS / "generate-ipad-personal-decks.py"),
                   str(source), str(stage / "personal-decks.json"), str(stage_cache)]
        if not args.cached_card_data:
            command.append("--refresh-card-data")
        run(*command)
        run(sys.executable, str(SCRIPTS / "prepare-ipad-card-art.py"), str(stage), str(stage_cache))
        run("node", str(SCRIPTS / "generate-offline-assets.mjs"), str(stage))
        new_version, new_entries = manifest(stage)

        def deck_asset(url):
            return url == "/personal-decks.json" or url.startswith("/a/")

        old_static = {url: entry for url, entry in old_entries.items() if not deck_asset(url)}
        new_static = {url: entry for url, entry in new_entries.items() if not deck_asset(url)}
        if old_static != new_static:
            raise ValueError("Deck-only candidate changed a non-deck asset")
        data = json.loads((stage / "personal-decks.json").read_text())
        if (data["revision"] != revision or exported_hashes(data) != source_hashes or
                source_snapshot(source) != (revision, source_hashes)):
            raise ValueError("Deck source revision changed during candidate build")
        # No implicit install or overwrite; publish only the separate candidate.
        if candidate.exists():
            raise FileExistsError(candidate)
        stage.rename(candidate)
        print(json.dumps({"status": "built", "baseVersion": old_version, "version": new_version,
                          "revision": revision, "decks": len(data["decks"]),
                          "unchangedStaticAssets": len(new_static),
                          "freshCardData": not args.cached_card_data,
                          "candidate": str(candidate)}), flush=True)


if __name__ == "__main__":
    main()
