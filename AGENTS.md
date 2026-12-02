# Magic – repository instructions

## Manabrew: upstream first

Before starting any new Manabrew implementation, read [the masterplan](docs/manabrew/MASTERPLAN.md) and run from the repository root:

```sh
python3 scripts/manabrew-upstream-audit.py check
```

If the upstream stable tag or exact commit differs from the recorded integrated baseline, prioritize the existing upstream integration issue (#128, or its successor) before new local application changes. Inspect upstream changes for the requested function first; reuse upstream implementation and remove redundant local patches only after regression tests. Use a dedicated integration PR with the maintainer’s `upstream-integration` label after inspecting the actual diff and tests. Work against a fresh main after integration. Do not equate an edited baseline or package version with integration.

Only an urgent restoration of an actual broken user path may precede integration. Use the smallest fix on a separate PR, document the reason and linked incident as `Upstream-First-Exception: #123 <reason>` in its body, obtain the maintainer's `upstream-emergency` label, and reconcile with upstream immediately afterwards. No exception for routine features. Never reset a user's game/decks or deploy untested code to satisfy freshness.

Repository administration, upstream policy work, and deck-only changes are not blocked by stale Manabrew. A provider failure is unknown freshness, not evidence that upstream is unchanged. Read-only diagnosis and isolated integration work may continue. Follow the relevant nested AGENTS.md as well; this local policy takes precedence for integration ordering.
