#!/usr/bin/env python3
"""Measure how far apps/manabrew has drifted from the integrated upstream base.

Every line that differs from upstream costs conflicts at the next integration,
so the drift has a budget in docs/manabrew/delta-budget.json (changed lines =
added + removed, per area and in total). The measurement compares committed
trees: the upstream commit from docs/manabrew/upstream-baseline.json against
<rev>:apps/manabrew (default HEAD). Uncommitted work is not counted.

  report  print the drift per area
  check   fail if an area or the total exceeds its budget, or the budget was
          recorded against another upstream commit
  update  write the current drift as the new budget

A pull request that grows the drift must raise the budget in the same diff,
which makes the growth visible in review. Shrinking it only prints a hint to
lower the budget with `update`.
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT / "docs/manabrew/upstream-baseline.json"
BUDGET = ROOT / "docs/manabrew/delta-budget.json"
PREFIX = "apps/manabrew"
SPLIT = {"src", "ops", "packages", "scripts", "tests", "forge-harness"}


def area(path):
    parts = path.split("/")
    if len(parts) == 1:
        return "(root files)"
    if parts[0] == "manabrew-rs" and len(parts) > 3 and parts[1] == "crates":
        return "/".join(parts[:3])
    if parts[0] in SPLIT and len(parts) > 2:
        return "/".join(parts[:2])
    return parts[0]


def parse_numstat(text):
    """Return {area: {"lines": n, "files": n}} from `git diff --numstat` output."""
    areas = {}
    for line in text.splitlines():
        if not line.strip():
            continue
        added, removed, path = line.split("\t", 2)
        lines = 0 if added == "-" else int(added) + int(removed)  # "-" marks binary files
        entry = areas.setdefault(area(path), {"lines": 0, "files": 0})
        entry["lines"] += lines
        entry["files"] += 1
    return dict(sorted(areas.items()))


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, text=True,
                          capture_output=True).stdout


def ensure_commit(baseline, fetch):
    commit = baseline["commit"]
    probe = subprocess.run(["git", "-C", str(ROOT), "cat-file", "-e", f"{commit}^{{tree}}"],
                           capture_output=True)
    if probe.returncode == 0:
        return commit
    if not fetch:
        sys.exit(f"upstream commit {commit} is not in this repository; run without --no-fetch")
    url = f"https://github.com/{baseline['repository']}.git"
    git("fetch", "--quiet", "--depth=1", "--no-tags", url, commit)
    return commit


def measure(rev, fetch):
    baseline = json.loads(BASELINE.read_text())
    commit = ensure_commit(baseline, fetch)
    out = git("diff", "--no-renames", "--numstat", f"{commit}^{{tree}}", f"{rev}:{PREFIX}")
    return commit, parse_numstat(out)


def total(areas):
    return sum(a["lines"] for a in areas.values())


def evaluate(commit, areas, budget):
    """Return (problems, hints) comparing a measurement with a budget."""
    problems, hints = [], []
    if budget.get("baseline") != commit:
        problems.append(
            f"budget was recorded against upstream {budget.get('baseline')}, baseline is now {commit}; "
            "after an integration run `python3 scripts/manabrew-delta.py update` and commit the result")
        return problems, hints
    limits = budget.get("areas", {})
    for name, entry in areas.items():
        limit = limits.get(name)
        if limit is None:
            problems.append(f"{name}: +{entry['lines']} changed lines in a new area without budget")
        elif entry["lines"] > limit:
            problems.append(f"{name}: {entry['lines']} changed lines, budget {limit} (+{entry['lines'] - limit})")
        elif entry["lines"] < limit:
            hints.append(f"{name}: {entry['lines']} changed lines, budget {limit} (−{limit - entry['lines']})")
    for name in sorted(set(limits) - set(areas)):
        if limits[name]:
            hints.append(f"{name}: no drift left, budget {limits[name]}")
    now, limit = total(areas), budget.get("total", 0)
    if now > limit:
        problems.append(f"total: {now} changed lines, budget {limit} (+{now - limit})")
    return problems, hints


def render(commit, areas):
    rows = [f"Drift of {PREFIX} from upstream {commit[:12]}: {total(areas)} changed lines "
            f"in {sum(a['files'] for a in areas.values())} files", ""]
    width = max((len(n) for n in areas), default=4)
    for name, entry in sorted(areas.items(), key=lambda kv: -kv[1]["lines"]):
        rows.append(f"  {name:<{width}}  {entry['lines']:>7}  {entry['files']:>4} files")
    return "\n".join(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("report", "check", "update"))
    parser.add_argument("--rev", default="HEAD", help="revision whose apps/manabrew is measured")
    parser.add_argument("--no-fetch", action="store_true", help="do not fetch the upstream commit")
    args = parser.parse_args()
    commit, areas = measure(args.rev, not args.no_fetch)
    if args.command == "report":
        print(render(commit, areas))
        return 0
    if args.command == "update":
        budget = {
            "_comment": "Generated by scripts/manabrew-delta.py update. Raising a number needs a reason in the PR.",
            "baseline": commit,
            "total": total(areas),
            "areas": {name: entry["lines"] for name, entry in areas.items()},
        }
        BUDGET.write_text(json.dumps(budget, indent=2) + "\n")
        print(f"wrote {BUDGET.relative_to(ROOT)}: {budget['total']} changed lines")
        return 0
    if not BUDGET.exists():
        print(f"{BUDGET.relative_to(ROOT)} is missing; run update", file=sys.stderr)
        return 1
    problems, hints = evaluate(commit, areas, json.loads(BUDGET.read_text()))
    print(render(commit, areas))
    if hints:
        print("\nDrift shrank; lower the budget with `python3 scripts/manabrew-delta.py update`:")
        print("\n".join(f"  {h}" for h in hints))
    if problems:
        print("\nDrift budget exceeded. Shrink the local delta, or raise the budget with "
              "`python3 scripts/manabrew-delta.py update` and say why in the PR:", file=sys.stderr)
        print("\n".join(f"  {p}" for p in problems), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
