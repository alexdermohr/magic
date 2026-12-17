# Hosted Forge decision audit (issue #332)

## Scope and evidence

The post-game audit is a small, lossy diagnostic projection, not a replay, save game, recovery journal, or evidence of receipt by a browser. It must not restore or mutate a game.

Baseline: the exact production Forge image associated with the reported match, source `f047ae49de49942baf1506ee01bd93d13ac1ff06`, image ID `sha256:ba1769ea2d315b5e21b6b50e623d99937273d4bd6b33147d8b60581c4fa7bdca`, was run in disposable containers without network access (task `2649e56c1ea94834977101ac`). All three four-seat controlled fixtures passed:

- Urza's Saga: third lore counter, chapter III stack object, one eligible Sol Ring, consumed chooseCards decision, Sol Ring on battlefield, Saga in graveyard (sequence 326).
- Urza's Saga without eligible artifact: chapter III resolved without chooseCards; Saga in graveyard (sequence 325).
- Brago seat: Thraben Inspector offered, payment prompt, confirmed mana payment, creature on battlefield (sequence 88).

Use `apps/manabrew/scripts/forge-tests/issue-332-native.py` with an existing matching worker and assets. These tests are controlled native-worker tests, not historical match replay or browser tests. No rule change is justified by these results.

Both reported browser versions have retained Commonserver bundles: 3.101.0 (e.g. `3c10e475fb3ba116bffc`) and 3.102.4 (e.g. `041c56a46d929fd3d457`). The version strings were verified in their actual entry JS assets, not inferred from directory names. Exact cached client-build identity during the reported game is unknown. Isolated browser/relay interaction tests against these retained releases remain required. Do not rebuild either version merely to test it.

## Storage and privacy

- Default location: `decision-audit-v1` under the node's configured persistent recovery root, using the existing volume but independent files and lifecycle. Optional `MANABREW_DECISION_AUDIT_DIR` overrides this; configure a private, persistent, dedicated directory per node, not a shared writer directory. Without either configured root, the audit is disabled.
- Only valid UUID game identities are archived. Each host-loop lifetime has a unique segment UUID.
- Keep the latest 4096 records or approximately 1 MiB per game segment, whichever is smaller. Header counts dropped records; a truncated prefix is not evidence that an event did not occur.
- On orderly host-loop exit, write a private JSONL archive (0700 directory, 0600 file on Unix) using a temporary file and atomic rename. Limit to 16 archives per root. Files older than seven days are pruned on the next archive operation, not by an idle timer. Partial files count towards retention. An abrupt process kill can lose the current in-memory segment. The archive is not a crash-durable recovery store.
- No raw responses, card IDs, hidden card names, candidate card lists, decks, hands, usernames, free-text errors or state snapshots are persisted. Public context consists of turn, phase, active/priority seat, stack depth and visible face-up Saga context. During attacker, blocker and damage steps, the projection also records life by seat (up to 16), assignment and creature totals, and up to 48 battlefield creatures with face-up names only, numeric stats, controller, tap state, player target and a fixed keyword subset. Blocker offers include available counts and up to 32 per-attacker option counts and restrictions. Submitted assignments are counted separately. Missing prompts do not establish why Forge skipped selection. The projection cannot reconstruct all continuous effects or prove legality. Counts and fixed classifications of offered casts/payments and selected cards are retained. The projection is operator-only, not exposed by a player endpoint.
- No added RPCs or additional snapshots. Diagnostic storage errors are logged without propagating to game logic; orderly exit performs a bounded synchronous archive write, so filesystem stalls can still delay teardown.

## Reading an archive

Read only as an authorized operator, by the known game UUID. The first JSONL line contains schema, game and segment UUIDs, host package version, start time, stored/dropped record counts and archive completeness. Subsequent lines contain sequence, elapsed milliseconds, event type and typed metadata. Correlate with existing deployment/build identity and client analytics; package version alone is not exact source identity.

`prompt_observed` means the host saw a prompt; `prompt_enqueued` means it sent to its local transport channel, not that the browser received/rendered it. `response_received`, `response_rejected` and `submit_ok` distinguish response arrival, protocol rejection and successful submission. A fenced prompt is not a general durable-consumption proof. The counts under `offer_context` distinguish visible creature cast offers from unclassified casts; they do not prove why a particular unknown card was unavailable. No archive is used by recovery.

## Qualification

The three projection/retention/failure tests passed on the Java Forge feature build (task `85cdb5510a0f41f5bb7e81ad`). Before production: verify a real hosted game produces the archive after orderly teardown, with recovery journal lifecycle intact; verify both archived browser versions on an isolated relay against the real worker. Coordinate integration with #187/#197 and the upstream lane #128. Keep #332 open until evidence covers the remaining browser and actual archive lifecycle. No competing release.

## Follow-up qualification (2026-12-14)

On candidate `8499465f` the real hosted-loop test now drives an actual native worker using exactly production image `sha256:ba1769ea2d315b5e21b6b50e623d99937273d4bd6b33147d8b60581c4fa7bdca` through a disposable, network-disabled worker. Two synthetic seats answer ten actual prompts; a concession triggers normal GameOver publication (not cancellation). The UUID `fc9b8e36-0a71-4c06-8460-bd12e0b09cce` binds the real result: 53 audit records, 7,241 bytes, no dropped records, recovery journal absent after completion. Expected event classes and absence of synthetic private names, card IDs, raw decisions and start requests were asserted. Task `77a9e4c02370430b8650a11c`: both new ignored/explicit tests passed. No prior passing rule or regular Rust tests were rerun.

The same task measured 203 microseconds per prompt projection for a 150-card synthetic view with 50 cast actions over 1,000 iterations, and 13 ms terminal archive write, on the Heim-PC debug test executable. This is a bounded diagnostic microbenchmark, not a production latency guarantee or a complete game A/B measurement.

Historical browser qualification: retained bundles `3c10e475fb3ba116bffc` and `041c56a46d929fd3d457` were served from their archived distribution files in two separate loopback origins with a disposable relay and the exact production Forge image. Task `27ae0b4f6b5b42bdbc9a2a73` records real client Authenticate frames reporting respectively 3.101.0 and 3.102.4, success on both, actual room joins and Brago Audit Fixture deck selection (99 cards confirmed by the relay). The older client then showed the Lobby error boundary (undefined.filter); the newer client was left in Selecting… with one of two seats ready. Neither reached GameStarted. The lab used synthetic deck data and a nonproduction hub stub; the failures are NOT yet proven production defects. A further isolated counterprobe excluding that stub was blocked before execution. Preserve these negative observations; do not infer a creature-cast result. The browser test is still open, as is the exact historical game cause.

Release gate: #333's upstream-first check run 49266720351 failed on the actual upstream v3.103.0 vs. local v3.102.4; deck validation and manabot CI passed. Coordinate #128 and the existing shared release lane rather than editing the baseline or releasing separately. Keep the candidate draft until real browser and integration evidence permits advancement.
