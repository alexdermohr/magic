# Decision journal and rewind

PvP and external Manabot games use `decisionJournal` and `journalRewind`.
The Journal tab shows redacted consumed decisions in journal games and snapshots
in legacy games. Both come from `gameView.checkpoints`.
Browser Play vs AI and browser-hosted tables use journal rewind by default
with built-in Forge AI, including rematches. Their private engine start request
sets `forgeAiPolicy: "deterministic-v1"` and disables legacy snapshot recording.
Native and node-hosted launchers still use legacy snapshots with built-in Forge AI.
The policy is not sent to the relay.

The policy pins a 20,000-unit work limit per Forge AI search, applied through
`GameRules.setAiWorkLimit` before match creation. Journal mode requires the
policy when a game includes built-in Forge AI. An absent policy preserves legacy
AI behavior. The engine rejects any value other than `"deterministic-v1"`,
including null and non-string values.
Changing the work limit requires a new policy version.

The exact policy remains in the journal's original start request and applies to
both live play and reconstruction. Replay requires the same harness/Forge artifact,
assets and effective preferences, with the same seed and policy. Replay does not
support crossing artifacts, versions or runtimes. Prompt, state and RNG
verification and the single-game isolation requirement still apply.

Magic also retains the explicit synchronous experimentalInternalAiReplay proof path and private durable browser recovery boundaries. These are compatibility paths, not evidence that old saved games can replay across engine artifacts. The integrated browser and native launch paths require independent recovery and rematch regression tests.

Local session snapshots (legacy phase checkpoints, cancelled mana payments and
failed action repeats) reuse Forge's in-place `GameMemento` and native
`UndoManager.rollbackTo`. The old `GameSnapshot` card/stack copier could lose
spell targets, reverse stack order and retain stale control. The memento keeps
original object identities. One game-thread recorder reuses scratch space and
unchanged immutable snapshots across independent standalone marks, without a
new delta history. Capture/restore problems fail the session instead
of resuming a partly restored game. Rollback truncates the native game log and
retains the independent remembered-hand snapshot. The same reflection metadata
is generated for native and WebImage builds. These are in-process marks only;
they are not persisted or used for cross-artifact recovery. Durable journal
reconstruction remains the independent verification path.

## Reconstruction and promotion

An approved restore vote freezes the authoritative engine. A fresh worker/process
replays the selected prefix from the original start request and seed, checking
every prompt, deciding seat, state witness and RNG position. The candidate becomes
authoritative only after terminal verification and publication of its final views.
Then the source is terminated. Failure disposes of the candidate and resumes the
source. There is no idle spare or shadow engine.

- Browser/WebView: `forge-engine.worker.js` supervises the engine and buffers
  candidate SABs until `forge:replay_ready`. Directive lanes and queued directives
  survive promotion; prompt IDs advance so stale responses cannot be accepted.
  The supervisor cancels owned child-worker error events and forwards the failure,
  preventing a second propagated report at the page's worker boundary.
  A child failure before startup returns the supervisor to its command handler
  so the same client can start another game. A client-side startup timeout
  terminates the hosting worker even if the child has not published its SABs.
  The browser also discards the worker after a forced end, including when
  Forge rejects the game after publishing buffers but before its first prompt.
- JVM/native: `journal_engine.rs` owns subprocess reconstruction and promotion.
  Replay has a 120-second total deadline; subprocess RPCs have 60-second deadlines
  and poll cancellation every 20 ms. Failed transports are killed and reaped,
  because their uncorrelated late replies cannot safely be reused.
- Ending the game or losing the authoritative worker cancels reconstruction.
  A queued non-restore directive prevents native promotion.

Forge global IDs and caches require one journal game per worker/process. Never
reconstruct inside the authoritative engine. Rewind temporarily holds two engines
and their card databases; container memory must allow for concurrent candidates.

## History and verification

`DecisionHistory` retains at most 64 MiB or 50,000 consumed inputs. Reaching the cap
stops recording but preserves rewind within the retained prefix. Successful rewind
discards the abandoned suffix. Votes and rewind requests are orchestration, not
recorded gameplay inputs. Full journals and witnesses contain hidden information
and must remain private to the engine host.

Interactive rewind exposes the latest 200 checkpoints, independently of the
retained journal prefix. Select a checkpoint that is still published.

Verification covers canonical prompts, every seat's view, spectator state, ordered
card identities in all zones (including libraries), and the primitive RNG stream.
It is not a serialization of every Forge field: delayed triggers and stack locals
are reconstructed by execution. Tests must compare continued play, not only the
restored board. Cross-runtime, cross-artifact and cross-version replay are unsupported.

Threaded RPCs read immutable views published by the game thread before prompts,
revisions and game over; they must never traverse live Forge zones. During replay,
UI views and checkpoint rows are deferred until the destination. Per-input
verification and remembered-hand updates still run.

Snapshot stack entries read descriptions cached on `SpellAbilityStackInstance`.
Calling `SpellAbility.getStackDescription()` for Fanatical Offering can allocate
a token prototype and advance Forge's card ID counter during live publication.
Replay defers those publications, so the next real token would get a different ID.

## Delivery API

`DecisionJournal` records inputs before dispatch. Version 2 batches contain the
exact `startRequest`, then ordered entries with `sequence`, `playerIndex`,
`prompt`, `action` and `verification`. Consumers choose either drained delivery or
`readDecisionJournal` plus cumulative `acknowledgeDecisionJournal`; never mix modes.
Acknowledgement cannot exceed the prefix already read. Retries and duplicate
acknowledgements are supported.

The delivery queue is limited to 4096 entries or 8 MiB. Overflow or legacy snapshot
restoration invalidates delivery explicitly. This queue is separate from retained
interactive history. `decisionJournalCommitBarrier` holds startup until sequence 0
is acknowledged and holds each decision until its own acknowledgement; acknowledge
only after durable receipt. Interactive rewind owns delivery and rejects this flag.

`exportReplaySnapshot` packages a pending boundary and prefix;
`restoreReplaySnapshot` reconstructs and verifies it in an isolated JVM. Export is
queued on the game thread, so acknowledge pending commit barriers first. Snapshots
pin the harness artifact, assets and effective preferences; these must remain
immutable during a session. Durable storage and host takeover are separate work.

## Regression check

`JournalRewindTest` (run by `yarn build:harness`) plays a seeded two-seat game with
dungeon venture and +1/+1 counters through turn 12 in one harness process,
rewinds to the first decision of turn 10, and reconstructs it in a second process.
Every later prompt and every seat's and the spectator's view must match the original
through the end of turn 12. A fixture that no longer adds counters or dungeon progress
after the target fails rather than passing with weaker coverage.
`ReplayOrderingTest` keeps Room choice order independent of JVM identity hashes.

The Forge AI case in `JournalRewindTest` uses two human seats and one built-in AI.
It requires bot attacks and paid, targeted casts on both sides of the rewind
target, compares continuation prompts, views and state/RNG witnesses, and checks
that a corrupt witness rejects the candidate without discarding the source.

`HarnessPlayPlumbingTest` forces the AI to exhaust its combat budget and verifies
that a required menace block uses a legal helper when another candidate cannot
block with that group.

Run the worker regressions against artifacts built from the same checkout:

```sh
yarn test:forge-rewind
yarn test:forge-rewind --forge-ai
yarn test:forge-rewind --forge-ai --native target/debug/self-hosted-node
yarn test:forge-webimage-rewind
```

`test:forge-rewind` defaults to the JVM harness jar. The native command needs
`libforgeharness` and a node binary built with `graal-forge`. Both check continued
play, corrupt replay rejection and concession during a pending rewind. For the
Web Image test, stage `forgeharness.js` and `forgeharness.js.wasm` in
`packages/forge-wasm/`, or pass `--launcher <path> --wasm <path>` to use build
outputs directly. It runs the Node package with real workers and SABs, checks bot
combat and targeting after the rewind target, then compares continued play after
the supervisor promotes the candidate.
It also rewinds a solo Jund Wildfire game to the resolution of Fanatical
Offering and checks that the Map token retains its original ID.

Web Image forwards Java stderr as `forge:log` at error level. The rewind test
allows only the known nonfatal ID-reset and future-edition notices; other error
logs and worker failures remain fatal.

Qualify each runtime before enabling its launcher. A macOS native build uses
Serial GC and does not qualify the Linux hosted build, which uses G1.

`journal_engine` unit tests cover node promotion, hung or crashed candidates and process
cleanup. `yarn test:forge-supervisor` covers browser worker promotion and teardown.


**Proof receipt (9 November 2026, JVM only):** Two independent seeds
per fixture passed: Constructed after 35 decisions and 8 further
actions, Commander Anowon vs Gahiji after 55 decisions and 20 further
actions. The original game process was killed before replay and
corrupt terminal witnesses were rejected. The proof JAR was made by
compiling the changed Java classes against a pinned existing JVM
harness, without touching the production PWA.

**Reliability boundary:** A later real replay of the persisted Constructed
fixture at seed 424244 failed at decision 26 with **state=different,
rng=equal**; the verification is computed on the engine game thread,
so this was not merely a discrepancy between two cached UI views.
A subsequent independent replay of that same seed passed. This proves
an intermittent nondeterministic state path that is **not captured by
the ReplayRandom stream**, although its concrete source is still open.
The debug-only JVM property manabrew.replay.debugWitness adds separate
view/zone digests to classify a future divergence without revealing
private card data. The --seed-start argument reruns one specific seed.

**Plausible root mechanism, confirmed in Forge source:** In JVM mode,
AiController evaluates card choices in a separate Game AI Eval thread.
MyRandom is a ThreadLocal that defaults to SecureRandom unless explicitly
seeded on the specific thread. AiController also branches on wall-clock
eval/combat deadlines. Those two mechanisms are not fully represented
by the ReplayRandom witness. WasmMain, by contrast, already sets
forge.synchronous=true *before* Forge classes initialize, making the
AI evaluation use the seeded game thread. Two isolated A/B proofs with
three seeds per fixture (six runs each) passed: explicitly passing the
game RNG into the AI eval thread and running synchronously via
forge.synchronous=true. A third proof using an isolated AI class with
both synchronous eval and no wall-clock cutoff also passed three seeds.
This supports the mechanism but does not independently prove which
path caused the specific intermittent divergence.

**Enforced boundary:** experimentalInternalAiReplay now rejects a
non-synchronous JVM before starting the match. The regression explicitly
verifies this negative path; the three-seed synchronous replay matrix
passed with this guard. A subsequent isolated WebImage build and real
Chromium IndexedDB/replay-continuation test establish the browser source
path below, but **physical iPadOS Safari Home-Screen verification remains
open**. Matching seeds are not a substitute for full engine state and
RNG verification. Any replay mismatch must abort restoration.


### Synchronous WebImage AI budgets

The pinned WebImage build overlays AI deadline, candidate-scan and search-clock
reads with the session-local `ReplayAiClock`. In a synchronous journaled game,
each budget-clock read consumes one fixed work tick (one virtual millisecond).
Existing deadline checks and bounded searches remain in force, rather than
choosing different actions based on the speed of the device or JIT. Outside the
journaled game thread the clock delegates to the original wall/monotonic clocks.
The overlay is compiled into a copy of the harness jar; the Forge checkout is
not modified. The build runs a probe of the actual cooperative timeout guard at
two different real execution speeds.

This does not migrate earlier saved games: their exact engine release remains
pinned. Resource-pressure fallbacks and other nondeterministic engine behavior
are not proven deterministic by this clock change. Full prompt, state and RNG
verification and the worker replay deadline remain necessary; a failed replay
must preserve the previous checkpoint.

### Long WebImage replay regression

With the current source-built Forge WASM and its generated personal-decks
fixture, run `yarn test:forge-webimage-replay --personal-decks <file>`
(optionally `--webimage-dir <directory>`). The same four-seat seeded
Commander fixture records 310 decisions in a separate Liftoff process,
reconstructs them in normal V8 and continues 35 decisions, then reconstructs
the extended journal in a fresh Liftoff process and continues another 10.
It checks the real terminal prompt, state/RNG witness, complete original
journal prefix and normalized seat view on each reconstruction. Counts and seed
are configurable; `--replay-heap-mib` optionally restricts V8's old-space
heap in both restore processes for a separate stress probe. Small heap limits
can make compilation or replay miss the deadline; they are not a recommended
production configuration. It reports actual response latency and process
RSS without printing private journal contents. Temporary synthetic journals
are removed on completion or failure. This tests real WebImage engine behavior
in Node, not physical Safari or the browser UI.

## Automatic offline WebImage recovery (10 November 2026)

**Scope:** Installed, version-pinned offline browser PWA, local Forge WebImage
with internal Forge AI, single-player only. Rust engine, other bots, external
hosts, multiplayer and old engine versions do not silently use this path.

- Each live prompt has an authoritative game-thread decision boundary:
  only decisions not already delivered, the current prompt, and the
  state/RNG witness. The original start request is emitted exactly once,
  even when no action has yet been consumed. Internal Forge AI runs
  synchronously and records all consumed inputs under its seeded RNG.
- The local-only ForgeAutoResume IndexedDB database commits the decision
  delta and last known-good boundary in a strict atomic transaction.
  Hidden card data remains private to this browser origin, never relayed,
  logged or included in analytics. Failed writes keep the older valid save.
- On a complete document restart the AppShell automatically checks for
  a checkpoint bound to the exact offline-assets manifest version,
  restarts a fresh WebImage worker, verifies the full decision history,
  prompts, state and RNG witnesses, then exposes the board and accepts
  the next player action. No restore button is required. An incompatible
  or corrupt snapshot fails closed instead of simulating a recovered game.
- A legitimate game over or deliberate leave clears the save. Background
  page disposal and an engine crash preserve the last committed checkpoint.
  Cross-version restores and storage eviction are not supported.

**Evidence:** TypeScript passed; 44 Vitest files / 249 tests passed;
9 Forge supervisor unit tests passed; full real Maven harness build and
existing JVM regressions plus BrowserRecoveryDeltaTest passed;
new Oracle GraalVM WebImage built with pinned Forge sources;
actual Chrome IndexedDB transaction and full reload tests verified.
Using the generated candidate offline PWA, the browser cached all
3,521 files, ran Anowon against Gahiji without network, fully reloaded,
and automatically restored exactly the same game ID. The fresh engine
accepted another player input and committed a newer decision to the
local journal. Independent process-reopen proof advanced the persisted
cursor from sequence 8 to 9 for game forge-1794323092812; the second
reproducible run reported REAL_OFFLINE_FORGE_AUTO_RESUME_PASS for game
forge-1794324078349, with identical ID, release and in-game life state.

Candidate manifest version: 7b84a2bf2cee1288bed4;
3,521 files, 405,489,476 bytes. Fresh Forge WebImage WASM SHA-256:
28159c46730b2d82cd1bef4ab1facaec496aa12b438fa20f63a88310bfa9be6c.

**Reproduce:** First install an isolated candidate release through
scripts/test-ipad-offline.mjs using a fresh MANABREW_TEST_PROFILE.
Then run scripts/test-ipad-recovery-reload.mjs with the same profile
and origin disconnected from the network. The narrower IDB transaction
countercheck is scripts/test-ipad-recovery-storage.mjs. Require a real
game ID and state/decision continuation, not merely a board screenshot.

**Unverified:** The user's real Safari Home Screen PWA, iPadOS background
process death, low-memory reloads, WebKit storage eviction and restore
across an application update. Chromium success is not Safari evidence.


## Hosted native crash recovery: transport prerequisite

The private native `forge_command` dispatcher now exposes the same journal
read/acknowledge, drain and snapshot export/restore calls as the JVM interactive
server. Native initialization pins the digest of the shared library containing
`forge_command`, resolved by GraalVM, before ordinary game startup. The replay
identity combines that pinned digest with assets and preferences. The supported
hosted Rust node links the library at build time (`build.rs`: `dylib=forgeharness`);
it does not use a Node.js FFI loader or `RTLD_LOCAL` plugin loading. The runtime
Dockerfile copies the library and assets into the image. Recovery requires those
files to remain immutable from process launch through worker exit. In-place
replacement between dynamic linking and initialization is not supported or
verified; replacement after initialization cannot alter the pinned digest.
Deploy upgrades by replacing the process/container, not its mapped library.
JVM snapshots retain the existing packaged-JAR identity.
Unavailable artifact identity fails closed for replay without disabling ordinary
play. The sequence parser rejects fractional and out-of-range values. These
are engine-local calls, not player or relay RPCs. The adapter regression checks
routing and malformed input rejection without claiming a live restore.

By default the hosted node enables interactive rewind rather than a durable
commit barrier. Do not enable both modes: the journal has one delivery owner.
A complete hosted crash recovery implementation must pin the exact engine and
assets, persist the private journal/start request and verified prompt boundary
atomically, acknowledge only after durable commit, and bind the restored engine
to the existing game/room/seat identities before accepting actions. Explicit
leave/game-over must invalidate the save; a crash or client disconnect must
not. A failed or incompatible replay must retain the last valid checkpoint and
must not fabricate resumed state. Verify in independent processes with a real
four-seat Commander game, including bot reconnection, post-restore actions,
crash before/after commit, stale responses, corrupt state and restart identity.
No production behavior changes until that lifecycle is implemented and tested.


The `yarn test:forge-hosted-journal-commit` regression
uses a synthetic four-seat Commander fixture and the same dispatcher in
the JVM interactive server or a supplied `--native <node-binary>` worker.
It forces a real process exit before decision 42 is committed and after it
is committed but before acknowledgement. It restores a verified decision-35
snapshot and replays the already fsynced journal tail, compares the four
private seat views and public view with the original, verifies every replayed
entry, accepts a further decision, and rejects a corrupt snapshot. It also
checks that a timed-out worker exits automatically with SIGKILL before caller
cleanup and cannot accept subsequent RPCs. Temporary
private checkpoint files are removed. This is an engine-level test, not
proof that the hosted node already persists a journal or resumes its room.

### Native verification (2026-12-02)

Commit `a69943b1803a6fa83b5900e456fab3c5d5d96d63`: the JVM and the
actual Rust hosted node's GraalVM 24 G1 shared-library worker both passed the
regression above (including snapshot export and restore through `forge_command`,
42 replayed decisions, a further accepted decision, wrong artifact and corrupt
snapshot rejection, and timeout termination). The native library was rebuilt
from the modified harness classes over the compatible packaged Forge jar; the
existing compatible Rust node binary was run in an isolated container without
network or a JVM. Library SHA-256:
`3e7c1373b9df3e17031f8df8884826b9de48f446bb1ba45eb3a3fa3af25ef747`.
Task `a61365fa12a74f1aa92a490b`, lifecycle receipt
`b5b823ff26f76881586bf6528f3ea257bd0560bc6b9fd58b8d88bf96aebbfa0c`.
This verifies the supported native loader, not arbitrary loaders, live file
replacement, a full fresh Docker build, or production rollout.

### Built-in Forge AI and timeout diagnostics (2026-12-05)

The hosted journal commit test also accepts `--forge-ai`:

```sh
yarn test:forge-hosted-journal-commit --native target/debug/self-hosted-node --forge-ai
```

This mode uses one external deciding seat and three deterministic-v1 Forge AI
seats in a four-seat Commander fixture. It requires actual bot play and checks
all private/public views, pre/post-commit process death, and continued play.
The existing four-external-seat test remains unchanged in scope.

Both modes passed against the previously built Linux Graal native worker
(node SHA-256 `d2445a0ce26f25b7fcd8addf99c53f7be11d83fcf092cb7dbd95a95bbbb80ef6`,
shared library SHA-256 `3ecb9234e21d8f526e57314bfd5b55b55541709fc43871d9199f683befe0acde`).
The built-in-AI proof is task `60553b0d4ec44f97bdc0a91b`, lifecycle
`c25f4c0901519b8b28fcb4ac0b3b05a4b785c74db1462e9329cda06197b52040`.
The external-seat proof and 23 passing node unit tests are task
`87172353f4404e4291d7b33a`, lifecycle
`6025be9e1cd10da5608a1c1fb1cd919e2f06423b71f14b3cc4c440dd2b9aba54`.

Transport failure diagnostics now identify the whitelisted RPC operation,
wait phase, worker PID and elapsed time without including private payloads.
This supports investigating the fatal RPC timeout reported in issue #187;
it does not establish why that particular historical call stalled.
These tests qualify engine-level reconstruction, not automatic room recovery,
new-image rollout or persistence of the failed production game.

### Opt-in hosted worker-loss recovery

On Unix, set SELF_HOSTED_NODE_FORGE_RECOVERY_DIR to an existing absolute,
non-symlink private directory (mode 0700) to pilot live-host worker recovery.
Without this variable, the existing hosted behavior is unchanged. The host
exclusively owns the commit barrier instead of interactive rewind. Forge AI
uses deterministic-v1. Repeat/record/rewind directives are unavailable in this
mode; concede remains journaled.

The host appends a private start manifest, decision entries and verified
prompt boundaries to a bounded 0600 journal. Each entry is fsynced before
acknowledgement; recovery checks the committed file against the live host's
cursor and history. After transport failure it restores a fresh worker with
the existing snapshot RPC, checks any committed tail, and swaps the worker
inside the same game loop. Old prompt IDs are fenced; an uncommitted input is
never automatically retried. There is at most one recovery attempt per
committed sequence. Explicit leave and game completion remove the journal;
failed recovery preserves it. Logs are limited to 64 MiB and 50,000 entries.
Use one private directory per single-game node. A host bound to a durable
relay owns its directory and drops the oldest retired journal to make room for
a fifth; any other host refuses it without erasing failed-game evidence. This bounds
journal storage to 256 MiB per dedicated node, excluding unrelated files.

If the directory is unavailable at game start, or a capacity or write/fsync
failure occurs during play, the host explicitly relinquishes recovery via the
private abandonDecisionJournal RPC. Forge releases the commit barrier without
acknowledging a non-durable action, and synchronizes the still-live game thread
at the next boundary. The host fences the old prompt once, discards the obsolete
recovery prefix, logs recovery unavailability, and continues ordinary live play.
It must not restore an abandoned history. Protocol/verification mismatches
remain fatal rather than silently accepting inconsistent state. A subsequent
worker loss in a game without recovery cannot be reconstructed. This fallback
currently provides a server warning, not a client recovery-status indicator.

This pilot assumes that the host and relay survive. It does not discover or
resume journals after host restart or recover previously lost games. Keep the
environment variable unset in production until realistic long-game and disk
budget checks and the release acceptance are complete. Retained failed-game
journals contain private game data and require private storage and explicit
retention. Use an isolated directory and account for retained logs.

After every committed action the host waits for the game thread to reach its
next prompt. A bot turn or a large token effect can take longer than one RPC:
the engine then answers "snapshot pending" after 30 seconds with the game
thread's class and method names, keeps the request queued, and the host logs it
and asks again, for at most 5 minutes per decision. Until December 2026 that
first 30-second wait ended the game with "snapshot failed: null" (issue #187).
Reconstruction allows the same 5 minutes per decision within its total deadline.

The private exportReplayBoundary RPC uses the existing game-thread boundary
capture and exact artifact identity without transferring the history. The
host validates its sequence and appends the compact witness. Full snapshot
export and restore remain compatible; history crosses the bridge only during
reconstruction. Ordinary RPCs retain the 60-second timeout; the restore RPC
uses its own cancellable total deadline (60s plus 100ms per committed decision,
clamped to 2–10 minutes). The deadline is a bound, not a recovery-time promise.

The Rust tests cover corrupt and incomplete logs, failed writes, capacity,
private permissions and committed tails including nonadvancing prompts. The
ignored native integration tests require MANABREW_TEST_NATIVE_NODE and
MANABREW_TEST_NATIVE_ASSETS. They inject an actual native worker into the
hosted loop and check worker death, four seat views plus observer view,
stale response rejection, continued play and explicit-leave cleanup.
Run them with cargo test -p self-hosted-node --features graal-forge --lib
hosted_recovery::tests -- --ignored --nocapture --test-threads=1 (with the
matching FORGE_NATIVE_LIB_DIR available at build time).

Initial qualification: 28 unit tests and two native integration tests passed
(task cfcaa0262a4b495aa87768da, lifecycle
 a8673f499123b9c23ce5086eb54358aa6cad90eeac0487643d176ae92ad1724a),
using a newly compiled host test with the compatible native worker artifacts
listed above. This is not a deployed relay end-to-end test.

Compact-boundary qualification (2026-12-05): a freshly rebuilt native library
(SHA-256 001c3fae52f89d111fc17da0c139a637239dd201973a74d65dd8a1ef084681a6)
passed the adapter and two native host crash regressions. The compact witness
was 330 bytes and exactly equal to the full snapshot with its journal removed
(task 5bb911c180b5447ea2cc5e9b, lifecycle
60e0d485ad41cd8b29b743f57e642df7d7eedd270e78adb7eebb2e5c8363ab0a).

The loopback-only hosted-relay-worker-loss.mjs fixture uses an empty disposable
relay, an owned native host process, four synthetic seats (three Forge AI),
and an observer. It disconnects and reconnects the human seat across worker
loss, checks the same game and views, rejects an old prompt, accepts a new
response and verifies explicit-leave journal cleanup. It refuses to run on a
relay with existing rooms. Set MANABREW_ISOLATED_HOSTED_TEST=1 and the native
binary/assets variables above; the relay must bind 127.0.0.1:29443 with the
fixture key. MANABREW_TEST_RECOVERY_DECISIONS sets the decision count (default
10); MANABREW_TEST_WORKER_FAULT=stop tests an actual RPC timeout (default kill).

The 10-decision process-death fixture passed (task ebb0163de2da4140b51247d3,
lifecycle efc62dd9a5fa39874d7f3a592482e67d6fc2ba4097a16cf77017329076ae2d61).
The 300-decision SIGSTOP fixture passed (task 331d97fed9c6482fb35535b6,
lifecycle 13a01a52fd31b465ad980509ab153510a588ad70b47f9d000fbc3e2d5e50517c):
61ms median, 81ms p95, 873325 journal bytes, 70.5s recovery including the
60s transport timeout. These are synthetic low-complexity game measurements,
not production latency or a host/relay-restart proof.

The 2,000-decision SIGKILL fixture passed (task bcd8309e505d44f88790404a,
lifecycle df68bb1ca9f29a38813f6262f3ac9424d0c6e14917081c88247e1b9314afcbb1):
200ms median, 342ms p95, 26183311 journal bytes, 181.8s recovery.
The recovery budget must exceed an ordinary RPC timeout; these measurements
do not qualify arbitrary long games or the 64 MiB limit for production.

Terminal-state regression qualification: wait for final game publication
when the live-threaded boundary export reports the terminal transition;
fence new inputs but permit replay of the committed terminal tail until the
outcome is handed off. Transport loss during final view collection remains
recoverable; journal cleanup follows outcome handoff. A fresh Graal build,
30 unit tests and three native tests passed, including an actual worker kill
after the last concession with exact equality of all five final views
(task c625bb6457bf4e228b178ba6, lifecycle
 ddcde3febf0ce41e9c1dfb535e51c2e4e7aa8d22df88c19f76bc7299c6575896).

Storage-failure qualification: a new native library
SHA-256 b25c0cae5d42d0ce4c96d96bd40ffb02abff749db3059cf147410023f87f5cee
passed the JVM adapter/barrier test, actual native capacity and read-only-file
failure cases, and all prior recovery cases (task 7859d9f219e747f798d64644,
lifecycle 620f155c5eae3b0ca1c0e4ec2a9c05c7d9c84332db9c3fe70f82350e07419afd).
The final Rust build passed 31 unit tests and five native tests, including
full retained-directory startup without erasure or game stall (task
30eee315260341e4904db9d8, lifecycle
6ac439ab810a71172d875c76d3cab516f467db84b8fb5b46a87a8356e8e632fb).
These tests do not establish production memory limits or complete host restart recovery.

The hosted relay fixture is also exposed as yarn test:forge-hosted-worker-loss.
The host verifies committed storage one record at a time against the live
history and serializes borrowed journal entries directly into the restore
payload. This avoids a full raw-file buffer, a second parsed history and a
cloned snapshot tree. Identical replay semantics and file-length, sequence,
identity and witness validation remain in force. A same-length tampered
journal is explicitly rejected by the new regression test.
The native build, 32 Rust unit tests and five native integration tests passed
(task 2f28557798a94556b348af2f, lifecycle
2e1a44e968ba44a26bd64a7d6bb4d6823ee61e1947a9b3276d8c535be22f49c6).
The preceding 2,000-decision run under a 2 GiB cgroup and one CPU passed
(task 1ee626b5f5204540a0e071a7, lifecycle
b5af6a5f9d824c31e4b647e379714b36d2b910db7b9957080abedddd0ca0db02):
187.1s recovery, 26,608,916 journal bytes, no OOM or OOM kill; the cgroup
reached its hard memory limit. That measurement includes reclaimable cache
and fixture overhead and is not evidence of adequate production headroom.

### Hosted recovery status

For a recovery-enabled active game the existing self-hosted-node room heartbeat
also carries its exact `gameId` and `recoveryStatus` (`ready`, `restoring`, or
`unavailable`). The existing five-second host drain tick publishes this
small status payload, so a reconnecting client does not depend on seeing an
earlier transient message. The ordinary heartbeat and relay authorization
remain unchanged; older clients ignore the optional fields. `HostedNodeHeartbeat`
and `HostedRecoveryStatus` are defined in `manabrew-protocol` and exported by
the existing Rust-to-TypeScript generator; both ordinary and recovery-aware
heartbeats use that shared serializer. The browser
accepts the status only from the current room host for the current active game,
pauses automatic/manual prompt responses during restoration, and displays a
waiting message or an explicit warning when recovery is unavailable. This is
a phase indicator, not a percent-complete estimate. Short restorations can
complete between heartbeats; terminal failure continues to use the existing
fatal/game-aborted path.

The native worker loss integration test now also asserts the engine status
at replacement spawn and after the verified prompt is restored. The Graal
build, 33 unit and five native integration tests passed (task
1216da97a91741d4b53ca3d0, lifecycle
7e8346f11c742c3e21c5c5602881aa25bdd76542875d969fb0c31a391b8cb8be).
Frontend TypeScript checking and 18 targeted tests passed (task
2e584ae148484a79b8c9747d, lifecycle
067abff9a50d61dad4e93614841bf70be40d62a660ed363a84cf1111645f581e).
These do not yet constitute a deployed browser/relay acceptance.

The shared wire contract was regenerated and validated (task
fb4e77bf1498434d8fcab33c, lifecycle
d25bd559221e08e97121d890fcf15a95fe1d500af1335f07924e5f95f31f74fd):
protocol crate tests, Graal node build, 33 node unit tests, five native
integration tests, TypeScript checking, and 18 targeted frontend tests passed.
The tracked binding mirror and Java prompt generation were verified in task
ef0a89c2f8dd45688af0db83 (no unrelated binding drift).

### Retained-room authority for cold host recovery

`ResumeRetainedRoom` reuses the existing `ResumeRoomRequest` payload, but
is a separate relay message. Unlike `ResumeRoom` it never creates an unknown
room or changes the host, seats, replay cache, or rematch state. A cold host
must first reclaim its authenticated service session. The relay checks its
attached room and original host player identity, room resume token, active
non-limited hosted Forge game, exact game ID, starting life, format and
capacity, frozen player order/decks, explicit seat indices and bot roster.
Missing, finished, reported-outcome and mismatched games are rejected.
Older relays reject the unknown message rather than silently accepting a
request with an ignored strictness flag. Never fall back to `ResumeRoom`
when a cold-start retained-room check is rejected.

### Opt-in dedicated cold host recovery

Set `SELF_HOSTED_NODE_FORGE_COLD_RECOVERY=1` together with the existing
`SELF_HOSTED_NODE_FORGE_RECOVERY_DIR` on a dedicated, non-playing Unix Forge
host configured for a single room. This is not a migration mechanism for
existing worker-only journals. A private persistent host identity and an
exclusive recovery-directory lock survive process replacement. The bound
journal has a fixed retained name, immutable start request and exact
room/game/roster binding; no discovery of legacy logs occurs.

On startup the host must reclaim an existing authenticated service session
(`AuthResult.reconnected`), then successfully invoke the strict
`ResumeRetainedRoom` check before starting the reconstructed engine.
A still-live host can first restore its room after a relay restart; the relay's
ephemeral player ID can legitimately change. The relay's current authenticated
host/room/token/roster comparison remains authoritative, not the historical
player UUID in the journal. A fresh authentication without an existing session
never grants cold-start authority. Loss of both host and relay authority
therefore fails closed, retains evidence, and does not recreate a room.

The journal reserves prompt-ID ranges durably before exposure, so restarted
hosts reject stale queued responses. Recovery restores the original seed and
engine identity and verifies replay before publishing fresh views. Incomplete
final records may be trimmed only for a valid bound journal under exclusive
ownership; complete corrupt records fail closed. Explicit leave/terminal
cleanup removes retained authority, and orderly abandonment retires or
invalidates it before unprotected play. A retained file must not be copied
between hosts or engine versions. Keep its directory and identity private.

The existing isolated native regression command
`yarn test:forge-hosted-worker-loss` accepts
`MANABREW_TEST_WORKER_FAULT=host-restart`, `relay-then-host`, or `both-loss`
in addition to worker kill/stop and relay restart. The cold modes require an
owned disposable native relay, explicit loopback isolation and the same
native engine artifacts. They check exact game/room/seat identities, all
private and observer views, prompt fencing, continued play, rejection of a
foreign service device and explicit cleanup. The both-loss case proves safe
refusal, not game recovery. Full physical host-loss or simultaneous
authority recovery is not established by these tests.

The production Dockerfile pins Rust 1.88, on which the standard library
`File::try_lock` is unstable. Recovery uses the existing locked workspace
`fs4` 0.13.1 dependency instead; the nonblocking exclusive native directory
and journal locks remain held by their original file handles. Failure to
acquire either lock is fatal to the attempted recovery, not an unlocked
fallback. The exact helper and directory-lock contention/release behavior
passed on the Rust 1.88 builder image (task 641b3326774647a4b0dd8416).

For a real host-owned bot test, additionally set
`MANABREW_TEST_HOST_OWNED_BOTS=1` with `host-restart`. The same fixture
uses the actual SpawnBot wire message, verifies all three persisted bot
names and seat identities, observes their disconnect and authenticated
reconnect, compares the human and observer views, fences old prompts,
continues play and checks explicit-leave cleanup. The external-seat
fixture still verifies all four private views; the owned-bot mode does not
inspect the bots' private state.
