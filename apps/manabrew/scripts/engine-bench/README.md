# Engine bench

> **Parity is DEPRECATED and NOT FUNCTIONING.** Do not run `yarn parity`, the parity harness (`manabrew-rs/crates/parity`), the parity debugger, or `DeterministicController`. Do not limit or shape a change to keep parity behavior; ignore any instruction here that exists only to keep parity runs passing.

Plays whole Forge games headlessly and records what each decision cost. Built to
answer #817, the four-seat Commander stall.

Two drivers, same game and same policy. `forge-wasm-game.mjs` runs the browser
engine on Node, `forge-jvm-game.py` runs the JVM harness. Having both is the
point: they differ in threading and in whether a profiler can name anything.

```sh
npm install --no-save @manabrew/forge-wasm@latest
node --trace-gc scripts/engine-bench/forge-wasm-game.mjs --seats 4 --out g4.jsonl > g4.log
python3 scripts/engine-bench/summarise.py 'g*.jsonl'
```

`--seats` 2 or 4, `--decks` a comma-separated list of `public/preset_decks`
basenames or deck files, `--out` the JSONL, `--timeout` seconds. By default the
human seat passes on every priority, so a reading is the AI's cost and not a
scripted line of play. `--policy greedy` plays a land a turn, casts what
auto-pay can cover and attacks with everything, which puts the human's
permanents on the board. The WASM driver explicitly requests Forge's internal
AI for all opponents; it rejects unexpected remote-seat prompts. Engine
errors, unsupported prompts, loop limits and timeouts are non-results, not
concessions or natural endings. The end record includes the winner only if a
terminal view was observed. This is a latency workload, not a head-to-head
win-rate test of two Forge builds.

`--engine <dir>` loads a checkout's
`packages/forge-wasm` (after `yarn build:forge-wasm`) instead of the npm
package. `--games N` plays N games in one engine and samples the host heap
between them. `--seed` pins the shuffle.

For the external controller path, build Manabrew WASM and run all Forge seats
through local Manabot instances:

```sh
yarn ensure:wasm
yarn bench:manabot --engine packages/forge-wasm --seed 7015 --out manabot-7015.json
```

This reports per-seat casts, land plays, abilities, passes, attackers, blocks,
mulligans, prompt/action counts, payment attempts/cancellations, optional choices,
card selections and target intent/ownership, plus the final outcome and
response-to-next-prompt latency.
Use `--decks`, `--timeout`, `--engine`, and `--wasm` to override its inputs.
Commander, Brawl, Oathbreaker, and 60-card constructed presets are supported;
all selected decks must share a format. Starting life follows the format and can
be overridden with `--starting-life`.

Personal Commander decks from the offline build are supported with
`--decks personal:<slug>,personal:<slug>,...` and use
`dist/personal-decks.json` (or the explicit `--personal-decks <path>`).
They retain all commanders, including partner pairs, and need no
intermediate deck conversion. For example:

```sh
node scripts/engine-bench/manabot-pop.mjs --engine packages/forge-wasm \
  --decks personal:anowon-rogues,personal:helga-skittish-seer \
  --seats 2 --games 12 --jobs 2 --out /tmp/manabrew-personal-bench
```

`--wasms` accepts one WASM directory per seat for direct policy A/B games.
`--forge-ai-seats 1,3` assigns those seats to Forge's internal AI, enabling a
direct Forge-versus-Manabot benchmark when the selected engine facade supports
mixed seats. Rotate the assignment between games to remove deck and seat bias.

```sh
yarn bench:manabot-pop --engine target/engines/prod --games 40 --out /tmp/pop-main
yarn bench:manabot-pop --engine target/engines/prod --wasms src/wasm,/tmp/wasm-main --games 24 --out /tmp/ab
yarn bench:manabot-pop --summarise /tmp/pop-main
```

`manabot-pop.mjs` plays that game `--games` times from `--seed-base`, `--jobs`
at a time, rotating side A through four seat pairs so every deck is played by
both sides. Without `--wasms` side B is Forge's AI; with two builds it is the
second one on the same seeds. The summary counts wins per side, deck and seat
with a sign test, play counts per seat-game, response latency and the bot's own
`decide`/`observe` time. A finished game is never replayed, so a stopped run
resumes only when its configuration and input SHA-256 hashes still match.
The population manifest binds the Forge runtime, ManaBot WASM, selected deck
files (including the personal deck export), benchmark scripts, optional model,
Node version and job count. Use a fresh `--out` directory when any input changes.
Older manifests can still be summarised but cannot be resumed as verified runs.
Timeouts, crashes and other non-results are counted by reason, separately from
wins. `partialLatency` reports completed prompt intervals from non-results,
including the sample count and maximum observed delay; it cannot measure an
unfinished final interval. Completed-game latency statistics remain separate.
Action counts describe external bot seats with observed prompts only. Internal
Forge AI actions are not fully instrumented here, so their counts are omitted
rather than reported as zero. Legacy results without agent metadata are
explicitly counted as unavailable for action statistics. Win counts still include every seat.
`--seats 2 --decks a,b` plays duels, side A alternating seats.
`manabot-game.mjs --trace chooseBlockers,chooseAttackers` writes each such
prompt with the seat's view and the decision as one JSON line on stderr; a
game the engine ends with an exception reports `outcome.reason` `engine_error`.

## Paired Forge strength against a fixed opponent

For an actual strength comparison between two Forge builds, use the existing
mixed-seat population runner with **identical** options apart from the engine
and output directory. Keep both engine directories and the external ManaBot
build immutable for the run. Prefer an explicit personal-deck export and
pre-register the pod, seed range and stopping point. This example rotates one
Forge seat against three unchanged ManaBots, reducing the ceiling effect of
two stronger Forge seats winning most games. Omit `--forge-count 1` for the
historical two-vs-two rotation.

```sh
for arm in base candidate; do
  node scripts/engine-bench/manabot-pop.mjs \
    --engine "target/engines/$arm" --wasms /path/to/fixed-mana-wasm \
    --personal-decks /path/to/personal-decks.json \
    --decks personal:anowon-rogues,personal:helga-skittish-seer,personal:malcolm-breeches-pirates,personal:the-master-multiplied \
    --forge-count 1 --games 32 --seed-base 510000 --jobs 1 \
    --out "target/forge-paired/$arm"
done
node scripts/engine-bench/manabot-pop.mjs --compare-forge \
  target/forge-paired/base,target/forge-paired/candidate
```

The read-only comparison checks the population manifests (fixed input paths
and hashes, seed range, runtime, seat rotation and configuration), then checks
actual deck/controller metadata and winning seat for each natural result.
Only Forge engine artifacts may differ. Unplanned seeds, incompatible manifests,
and invalid winners are rejected. Missing, timed-out, forced, drawn and other
non-results are never awarded a win. The JSON reports paired gains/losses,
complete-pair win-rate difference, a conservative range over incomplete pairs,
an exploratory exact two-sided discordance test and separate completed/partial
latency. The per-seed records make seat assignment and discordant outcomes
auditable. Four pairs are a smoke test, not a strength verdict; use multiple
distinct representative pods and adequate complete pairs for conclusions.

This compares **Forge engine plus AI** against the same external opponent,
not two different internal Forge builds inside one game. Only attribute
differences specifically to AI when the candidate's source/patch delta and
build inputs establish that isolation. External-policy ceiling/floor effects
and correlated deck matchups limit generalization; direct decision probes remain
necessary. Latencies are mixed-seat response intervals; separate controlled
latency workloads are still needed. Run arms under comparable machine load
and do not run heavy benchmarks against active production sessions.

Tests: `node --test scripts/engine-bench/forge-strength-pairs.test.mjs`.

## Forge Commander lethal (default)

The WebImage and hosted native build apply the narrow commander-lethal overlay
after forced-attacks. The actual full AI controller may prioritize a legal,
unblocked, sufficient commander attack in the Commander variant when only one
creature can attack. It does not force an all-creature assault, alter prediction
calls, sum partner damage, or choose historically damaged opponents without
an attainable kill. Build probes cover the actual legal declaration and
negative cases in three- and four-seat games. The broad historical pressure
overlay is now diagnostic-only; its isolated benchmark remains available.

## Forge counterspells for a rival (default)

Unpatched, the Forge AI chooses a counterspell by the mana value of the spell on
the stack alone. It protects the leader's attacker from a weaker opponent's
removal exactly as often as its own creature. The overlay lets removal or damage
resolve when it hits only another opponent who is not behind its caster
(`ComputerUtil.evaluateBoardPosition`), or an attacker coming for the AI. When a
player who is ahead removes something from one who is behind, countering stays
possible. The build probe `CounterRivalProbe` holds both directions in a
four-seat game, including Key to the Side-Door, Path to Exile and Arcane Denial.
It is a decision test, not a win-rate measurement.

## Forge Commander target selection (experimental)

After preparing the pinned Forge source and building the JVM harness, run
`yarn test:forge-commander-pressure` from `apps/manabrew` with a JDK installed.
The opt-in test compares the unmodified Forge AI against an isolated
Java classpath overlay from `patches/forge-ai-commander-pressure.patch`.
It constructs a real three-player Commander game with one opponent at 20
commander damage and another at zero. The baseline fails to consistently
attack the nearly eliminated player, while the candidate prioritizes them.
The script verifies the Forge pin and leaves the checkout untouched.
This is JVM-only: the PWA still uses the pinned WebImage and the patch
has not established a win-rate advantage.

## Experimental learned opponent

A fully local, **bench-only** third decision policy can learn cast-vs-cast
preferences from ManaBot traces and rerank Forge-offered actions. It is not
enabled in the normal iPad or Linux clients and has not demonstrated a win-rate
improvement. See [LEARNED_POLICY.md](LEARNED_POLICY.md) for exact commands,
limitations and first results.

## A run, not a game

```sh
node scripts/engine-bench/stress.mjs --tag main --seats 2,4 --games 12
node scripts/engine-bench/stress.mjs --tag pr --engine packages/forge-wasm --seats 2,4 --games 12
python3 scripts/engine-bench/pool.py scripts/engine-bench/runs/pr \
  --baseline scripts/engine-bench/runs/main --fail-over 25
```

`stress.mjs` plays a matrix, a game per process, `--jobs` at a time (half the
cores by default). Decks rotate through a pool: the ten Commander presets, or
`--decks` as a list or a directory of deck files. `--per-engine N` plays N
games back to back in each process, which is what a tab does. `pool.py` reads
the run as one population: same-turn percentiles by seat count and prompt
type, game outcomes, human acts, loop flips, rss per game and GC pauses under
`--trace-gc`. With `--baseline` every cell is a ratio and `--fail-over` turns
it into an exit code. `--json` keeps a run's table for a later baseline.

Two hundred decisions per cell is where the p90 stops moving between runs.
Twelve 4-seat games is about two thousand `chooseAction` decisions.

## A/B

```sh
node scripts/engine-bench/fetch-engine.mjs --into target/engines/prod
node scripts/engine-bench/stress.mjs --tag ab --engines prod=target/engines/prod,pr=packages/forge-wasm \
  --seats 2,4 --games 30 --jobs 3
python3 scripts/engine-bench/pool.py --ab scripts/engine-bench/runs/ab --fail-over 20
```

`fetch-engine.mjs` assembles an engine directory from a deployed site: the
launcher and wasm players are running, under this checkout's facade. No Web
Image toolchain and no npm release needed to bench prod or staging
(`--from https://staging.manabrew.app`).

`--engines` plays the one plan under every arm, same seeds and decks, arms
interleaved in the queue so machine load lands on both. The first arm is the
control. `pool.py --ab` gives each cell the ratio of p50 and p90, a 95%
bootstrap interval and the share of resamples in which the arm is slower.

The bootstrap resamples games, not decisions. A game's decisions rise and fall
with its board, so an A/A test over decisions reported a 25% difference that
was not there; over games the same run reads 0.7-1.2. That is also why the
interval narrows with games rather than decisions: eight per arm is a smoke
test, thirty is where a 20% change separates from noise. `--fail-over` fails
only when the whole p50 interval sits above the threshold.

Read the same-turn half. The cross-turn half contains whole opponent turns.
`docs/agents/LATENCY_ANALYSIS.md` has the rest of the traps.

A local arm does not need a release either. The Web Image build takes about
100 seconds, not the hour the module size suggests, and `--engine
packages/forge-wasm` runs its output:

```sh
export WEBIMAGE_GRAALVM_HOME=~/.local/graalvm/graalvm-25.3.4.1-dev+0.1/Contents/Home
./scripts/build-forge-wasm.sh
```

The build also leaves a `forgeharness.js.wat` next to the module, about 750MB,
which is the only way to put names on a wasm profile. It only matches the
`.wasm` from the same build. Wasm has no system properties, so the AI's deadline
cannot be pinned there; see the JVM driver below for a controlled pair.

## What it is for

The browser tests measure the client. This measures the engine: same Forge, same
worker, no render loop in front of it. A four-seat Commander game takes about
two minutes and reproduces the production stall signature.

Run it under `--trace-gc` and `summarise.py` sums the collector's pauses, which
is what tells a GC pause from a slow AI search. The engine's Java heap is the
host's, because the Web Image build targets WasmGC and declares no linear
memory, so there is no engine-side heap cap to raise.

## The JVM driver

```sh
node scripts/harness.mjs build
python3 scripts/engine-bench/forge-jvm-game.py --seats 4 --out g4.jsonl --jfr g4.jfr
```

Wasm frames in a released build carry no names, so a profile there stops at
`wasm-function[51278]`. The JVM gives Java stacks for the same AI on the same
board, which is how #817 was found.

A seed replays the same game on both runtimes when the human seat answers the
same way: `--policy greedy` here mirrors the wasm driver's, and the seat names
match. So a stall seen in a `stress.mjs` run can be replayed on the JVM by seed
with `--sysprop forge.synchronous=true --jfr`, and the fix measured on the
identical game (same decision count, same turn count) rather than on a
population. That is how the alternative-cost and `canGainKeyword` reorders in
witchesofthehill/forge#13 were found and checked.

`jfr-top.py` ranks the frames in a recording by self and inclusive samples, and
splits the samples by thread so the AI's search can be told from the rules
engine.

```sh
python3 scripts/engine-bench/jfr-top.py g4.jfr
python3 scripts/engine-bench/jfr-top.py g4.jfr --thread 'Game AI Eval'
```

Do not A/B whole games without pinning the AI's deadline first. See below.

## The AI spends whatever you save

`AiController.chooseSpellAbilityToPlayFromList` bounds its own evaluation
against a wall clock, both with a timed `future.get` and with a cooperative
deadline checked between candidate abilities. Both read `game.getAITimeout()`,
five seconds by default.

So the AI does not do a fixed amount of work per decision. It does as much as
fits in the budget. Make the engine faster and it evaluates more candidates in
the same five seconds: it plays differently, the game diverges, and the wall
clock barely moves. An engine change can remove half the work and look like it
did nothing.

`--ai-timeout 600` pins the deadline high enough that it never binds. That alone
is not enough: with it, four A/B pairs still diverged and gave 30%, 69%, 76% and
5% for the same change. Add `-Dforge.synchronous=true`, which the fork already
has for Web Image and which runs the AI evaluation on the calling thread, and
the games replay exactly, same decisions and same priorities in every board
bucket.

```sh
python3 scripts/engine-bench/forge-jvm-game.py --seats 4 --counters \
    --ai-timeout 600 --sysprop forge.synchronous=true --out arm-a.jsonl
```

Use both for any engine A/B. Without them a fixed seed is not a control, and the
same change can measure anywhere between 5% and 76%.

## Counting instead of timing

`--counters` records what the engine did for each decision rather than only how
long it took: static-ability passes, calls to `getValidCards`, cards examined by
them, `Card.isValid` and `CardProperty.cardHasProperty` entries, and how many
times an AI seat took priority. A count is deterministic where a duration is
not, so it survives the divergence that makes whole-game A/B useless.

It needs the engine counters, which live on the fork's `khaliostr/decision-counters`
branch and are not in a release build. Check that branch out in `forge/`, rebuild,
and pass the flag:

```sh
git -C forge fetch origin khaliostr/decision-counters && git -C forge checkout khaliostr/decision-counters
node scripts/harness.mjs build
python3 scripts/engine-bench/forge-jvm-game.py --seats 4 --counters --out c4.jsonl
python3 scripts/engine-bench/counters.py --type chooseAction 'c4*.jsonl'
python3 scripts/engine-bench/property-chain.py 'c4*.jsonl'
```

`counters.py` bins by battlefield size rather than by turn, and reports per AI
priority as well as per decision. Both matter. A decision here is the gap
between two prompts to the human seat, and at four seats that gap holds three
AI seats taking priority where two seats holds one, so per-decision counts are
not comparable across seat counts. It also reports the share of each decision
spent inside `isValid` and `cardHasProperty`, measured with nanoTime and
corrected for what nanoTime itself costs, which is a number the profile does
not give you.

`property-chain.py` joins the property histogram to `CardProperty`'s if/else
chain and says how many string comparisons the engine walked to answer them.

Everything is behind `-Dforge.engineCounters=true`, a static final read at class
init, so it folds away when it is off. An earlier round of this used atomics and
two `nanoTime` calls on every `checkStaticAbilities` and had to be reverted
(forge `9d14d1511bf`).
