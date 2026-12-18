#!/usr/bin/env python3
"""Check exact Manabrew upstream freshness; do not mutate a checkout."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = "witchesofthehill/manabrew"
REMOTE = f"https://github.com/{UPSTREAM}.git"
SHA = re.compile(r"[0-9a-f]{40}")
TAG = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+")
BASELINE = "docs/manabrew/upstream-baseline.json"


def command(*args):
    return subprocess.check_output(args, cwd=ROOT, timeout=60, text=True).strip()


def identity(tag, refs):
    if not TAG.fullmatch(tag):
        raise ValueError(f"Unsupported stable release tag: {tag!r}")
    mapping = {}
    for line in refs.splitlines():
        sha, ref = line.split()
        if not SHA.fullmatch(sha) or ref in mapping:
            raise ValueError("Invalid or ambiguous Git tag response")
        mapping[ref] = sha
    ref = f"refs/tags/{tag}"
    if ref not in mapping:
        raise ValueError("Latest release tag could not be resolved")
    return {"repository": UPSTREAM, "tag": tag, "commit": mapping.get(ref + "^{}", mapping[ref])}


# Where the latest upstream identity came from: "release" (GitHub release API)
# or "tags" (highest stable Git tag, used when the API is unreachable).
SOURCE = {"latest": None}


def highest_stable_tag(refs):
    best = None
    for line in refs.splitlines():
        parts = line.split()
        if len(parts) != 2 or not parts[1].startswith("refs/tags/"):
            continue
        tag = parts[1][len("refs/tags/"):].removesuffix("^{}")
        if not TAG.fullmatch(tag):
            continue
        key = tuple(int(x) for x in tag[1:].split("."))
        if best is None or key > best[0]:
            best = (key, tag)
    if best is None:
        raise ValueError("No stable release tag found")
    return best[1]


def latest():
    try:
        tag = command("gh", "api", f"repos/{UPSTREAM}/releases/latest", "--jq", ".tag_name")
        source = "release"
    except (OSError, subprocess.SubprocessError) as exc:
        # The release API can be unavailable (rate limits, token scope). The
        # public tag list still yields an exact identity; label it as such.
        print(f"Release API unavailable ({exc.__class__.__name__}); falling back to Git tags.", file=sys.stderr)
        tag = highest_stable_tag(command("git", "ls-remote", "--tags", REMOTE))
        source = "tags"
    if not TAG.fullmatch(tag):
        raise ValueError(f"Unsupported stable release tag: {tag!r}")
    ref = f"refs/tags/{tag}"
    result = identity(tag, command("git", "ls-remote", "--tags", REMOTE, ref, ref + "^{}"))
    SOURCE["latest"] = source
    return result


def baseline(revision=None):
    def read(path):
        return command("git", "show", f"{revision}:{path}") if revision else (ROOT / path).read_text()
    data = json.loads(read(BASELINE))
    if data["repository"] != UPSTREAM or not TAG.fullmatch(data["tag"]) or not SHA.fullmatch(data["commit"]):
        raise ValueError("Invalid upstream baseline")
    version = json.loads(read("apps/manabrew/package.json"))["version"]
    if data["tag"] != "v" + version:
        raise ValueError("Integrated baseline tag disagrees with package version")
    return {k: data[k] for k in ("repository", "tag", "commit")}


def app_change(paths):
    return any(p.startswith("apps/manabrew/") for p in paths)


def labeled(pr, name):
    return any(label.get("name") == name for label in pr.get("labels", []))


def emergency(pr):
    return (
        labeled(pr, "upstream-emergency")
        and bool(re.search(r"^Upstream-First-Exception: #[1-9][0-9]*[ \t]+\S[^\n]*$", pr.get("body") or "", re.M))
    )


def decision(current, remote, paths=None, pr=None, previous=None):
    if paths is not None and not app_change(paths):
        return "out-of-scope"
    if current == remote:
        if pr is not None and previous != remote:
            return "integration" if labeled(pr, "upstream-integration") else "unreviewed-integration"
        return "current"
    if pr is not None and emergency(pr):
        return "emergency"
    return "stale"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("check", "status"))
    parser.add_argument("--pr-event", type=Path)
    args = parser.parse_args()
    try:
        paths, pr = None, None
        if args.pr_event:
            pr = json.loads(args.pr_event.read_text())["pull_request"]
            base = pr["base"]["sha"]
            if not SHA.fullmatch(base):
                raise ValueError("Invalid PR base SHA")
            # The checked-out PR merge commit contains the exact base as a parent.
            parents = command("git", "show", "-s", "--format=%P", "HEAD").split()
            if base not in parents:
                raise ValueError("Expected PR merge checkout with the event base as parent")
            paths = command("git", "diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--").split("\0")
            if not app_change(paths):
                print("PASS: no Manabrew application change.")
                return 0
        current = baseline()
        remote = latest()
        previous = baseline(base) if pr is not None else None
        status = decision(current, remote, paths, pr, previous)
        print(json.dumps({"baseline": current, "latest": remote, "source": SOURCE["latest"], "status": status}, indent=2))
        if args.mode == "status":
            return 0
        if status == "emergency":
            print("Documented maintainer emergency exception; reconcile with upstream afterwards.")
        if status == "unreviewed-integration":
            print("A changed baseline requires a dedicated, maintainer-labeled upstream integration PR.", file=sys.stderr)
            return 1
        if status == "stale":
            print("Integrate upstream first via the existing upstream issue; do not just edit the baseline.", file=sys.stderr)
            return 1
        return 0
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"Upstream freshness unknown: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
