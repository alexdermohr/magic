# Seat client

`apps/manabrew/ops/commonserver/seat-client.mjs` lets a machine-operated guest hold one ordinary human seat without the
graphical client. It speaks the existing relay and Forge seat protocol, contains no engine and
decides nothing: it prints the open decision as JSON and sends the answer it is given. It needs
Node 24 and no packages.

`serve` is the long-running process that owns the connection. Every other command is a short call
to it over a private Unix socket and prints one JSON line: `{"ok":true,"result":…}` or
`{"ok":false,"error":{"code","message"}}` with exit code 1.

## Starting

```sh
node seat-client.mjs serve --name Dot      # as a background job
node seat-client.mjs login FILE            # FILE holds the site access password
node seat-client.mjs join ROOM_ID
node seat-client.mjs deck "Deck name"
node seat-client.mjs ready
```

`login` includes the table list it received from the relay. Use an id from that list and the deck's
name if you know it. `rooms` and `decks` fetch their current lists on request. Joining a listed id
sends `JoinRoom` directly and waits for the relay to confirm the seat. A lookup by name uses a fresh
list to check for ambiguity.

The connected player who has been at the table longest runs it: `format Commander` first, because it
clears readiness, then `bots "Deck A" "Deck B"` for one server bot per deck, and `start` when everyone
is ready. `bots` replaces the bots it seated before; without a deck it removes them.

In the lobby of a table on the Forge server, the relay holds the seat of a player who loses the
connection for five minutes, with deck and readiness. The game can start in that time, and the
player joins it on return. `leave` gives the seat up at once.

Stop the process with `leave` and `stop` after the session. A connected seat counts as a connected
human, so it blocks automatic releases.

### As a user service

`manabrew-seat.service` runs `serve --idle-exit 60` without a time limit, so a long game does not lose
its seat. The state directory must exist and hold the seat name, that is, `serve --name` ran once.

```sh
systemctl --user start manabrew-seat       # then login; starting alone connects nothing
systemctl --user stop manabrew-seat        # pause: the relay holds the seat, up to 24 h
```

- One start is one session. The unit is not enabled and never restarts itself. After a crash, a
  reboot or a stop, the seat stays away until someone starts it and logs in.
- `leave` gives the seat up; `stop` and `systemctl stop` keep the table id for the next login. That
  login returns only to a running or finished game that still lists the seat, never to a table that
  went back to the lobby.
- After 60 minutes without a running game and without a command, the process leaves the table and
  ends, so that a forgotten seat does not hold up releases. A running game is never ended this way.

## Access and secrets

The guest uses the same access page as a browser. `login` reads the password from a file path, so
it never appears in arguments, environment, output or logs. With Grabowski, pass it through
`secret_use` with `{SECRET_FD_PATH}` as FILE. The process keeps only the resulting session cookie,
and only in memory; after a restart of the process, log in again.

The state directory (default `~/.local/state/manabrew-seat`, mode 0700) holds the seat name, its
device secret and the table id. The device secret is what lets the same guest reclaim its seat. Do
not copy or print `identity.json`. Use one directory per guest.

## Playing

```sh
node seat-client.mjs wait                          # returns when a decision is open
node seat-client.mjs answer PROMPT_ID '{"type":"act","actionId":"…"}'
```

- `prompt.input` lists the legal options, `prompt.names` resolves the ids, `prompt.answer` lists the
  accepted answer forms. `card ID` prints the full data of one visible card.
- `wait` blocks until a decision is open (`--timeout`, default 25 s). It does not poll: the engine's
  prompt ends the call within milliseconds.
- `answer` waits for the next decision of this seat and returns it, so one call per decision is
  enough. `--wait` (default 20 s) counts from sending the answer. `--brief` omits the board.
- `log` in both replies lists what happened in public since the previous reply, so the operator sees
  the turns that fast bots and `auto` played meanwhile. It keeps the newest 60 entries and counts
  the rest as `omitted`; `log --since ENTRY` prints them, and `log` alone the whole game.
- Keep both below the limit of the caller. Grabowski's `terminal_run` ends every command after 30 s.
- Mana: `{"type":"pay","auto":true}` taps lands into the pool, the next `pay` spends the pool.
  `mode auto` sends that second answer itself when the pool covers the same cost. The form in
  `prompt.answer` is always the one that applies. `noEffect` means that the engine returned the same
  decision; for mana it usually means the cost cannot be paid, so cancel.
- The engine asks for targets one at a time. An empty `chosen` ends the selection.

### Passing

A plain `{"type":"pass"}` passes once. `{"type":"pass","to":"nextStop"}` and `"to":"endTurn"` are the
two pass buttons of the web client with its default stops: main phases and attacks on the own turn,
the end step on other turns. The engine still asks when something can be answered on the way.

A pass ends when the engine asks again, so a plain pass comes back after each resolved object. With
`{"type":"pass","to":"nextStop","exhaustStack":true}` one answer lets the objects which are on the
stack now resolve and then skips empty windows up to the next stop. A new spell, ability or trigger,
and combat with attackers, still ask. The current step counts as a stop here: after a spell of your
own resolves in your main phase, you are asked again in that phase.

### Automatic and full control

`mode full` (default) hands every prompt to the operator. `mode auto` applies the rules by which the
web client answers a prompt itself: passing when nothing except mana can be activated, the only legal
target, color, number or selection, a single recipient of combat damage, reveals and rolls. It also
confirms a payment from the pool after the operator let the engine tap for it. The mode is stored
with the seat. Optional costs and other prompts with a choice go to the operator
unless the operator has explicitly remembered that choice. The unattended client also submits
empty assignments when Forge offers no attacker or no attacker can meet its minimum number of
blockers and none must be blocked. For actual combat choices both clients receive the same public
comparison when a single ordinary block suffices or a commander threatens lethal damage on the
return attack. This changes neither the set of choices nor the answer.

`auto` in the next decision lists what was answered locally since the operator's last answer, with
the reason. A prompt that comes back unchanged or was refused is not answered automatically a second
time. `src/components/prompts/internal/seatClient.test.ts` compares the rules with the web client.

`answer.outcome` is the readback:

| Outcome              | Meaning                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| `accepted`           | The engine moved on (`confirmedBy` a new state, prompt or the end)       |
| `rejected`           | The engine refused it; the decision opens again                          |
| `notDelivered`       | The connection broke before the relay took it; the same decision is open |
| `awaitingOtherSeats` | The opening roll, which every seat acknowledges                          |
| `unconfirmed`        | No confirmation within 15 s. Use `wait`; never repeat the answer blindly |

Before sending, the client refuses a prompt that is no longer open (`stalePrompt`), was already
answered (`duplicateAnswer`), belongs to another game, or an option that was not offered
(`invalidAnswer`).

### Remembering one choice

When a decision shows `canRemember`, you can choose to apply that answer to the same question in
this game. Use `remember: true`, `game` and `seat` in the MCP `answer` call. Supply the full game id
and seat id from the current `wait` or `answer` reply.

```sh
node seat-client.mjs answer PROMPT_ID '{"type":"decision","value":true}' --remember --game GAME_ID --seat SEAT_ID
node seat-client.mjs remembered GAME_ID SEAT_ID
node seat-client.mjs forget GAME_ID SEAT_ID KEY
```

The opt-in uses the browser checkbox's key. The deciding player, card name, wording, labels, and
ordered player targets must match. `chooseBoolean` questions with a source card qualify. Card and
spell targets require a new decision.

The ordinary answer acknowledgment does not wait for the opt-in. The seat saves the choice only when
a later native prompt for the same game, seat and connection proves that Forge took the answer. There
is no deadline: an opponent may think for minutes first. A higher prompt id alone is no proof: a
restored or rewound Forge engine, or another player's concession, reissues an open decision under a
new id. Every hosted prompt therefore carries `lastTakenPromptId`, the latest prompt of this seat whose
answer Forge took and kept. A successor that does not name the opt-in's prompt discards the opt-in. A
host that does not send the field yet gives no such proof: there, the same question under a new id goes
back to the operator, the opt-in stays pending, and the opposite answer discards it. `answer.rememberStatus` and
`game.remembering` in `wait` and `status` show the state of the latest opt-in:

- `pending`: no later prompt for this seat yet. The choice is not applied.
- `saved`: the choice applies to every later identical prompt.
- `discarded`: with `reason` `replayed`, `notTaken`, `rejected`, `rewound`,
  `seatLost`, `disconnected`, `relayError`, `gameOver`, `superseded` or `forgotten`.

`answer.remembered` is true only for `saved`. Discarding an opt-in does not change an accepted answer. If Forge later
refuses the saved choice itself, the seat forgets it. A merely stale automatic answer keeps the choice but
hands the reissued question to the operator.
A relay error discards an opt-in only while its answer has no acknowledgment. During an open vote to
restore an earlier position, no choice is saved or applied; once it is declined, a prompt that opened
meanwhile counts as proof, and a saved choice answers the prompt that is still open.
`remembered` lists saved and pending choices with their `status`, and `forget` removes either.

The running seat keeps choices through a reconnect while the relay holds its place in the same game.
A new game, a lost seat or a stopped seat process clears them. An identical new prompt uses the
stored answer once before Wake, in both modes. If the automatic answer gets no readback, the seat
requests a resync once. A reissued prompt goes back to the operator. `remembered` and `forget` are
also MCP tools. The API simulation has its own seat, and the Realtime lease suspends this feature
while it owns a seat.

## Waking the operator

`wait` and `answer` only help while the operator's turn is running. Once a turn has ended, nothing
in the seat client can start a new one; that needs an event input of the operator's platform.
`seat-events.mjs` serves the one that ChatGPT dots have,
[MCP Events](https://developers.openai.com/plugins/build/mcp-events):

```sh
node seat-events.mjs --port 18190          # MCP on http://127.0.0.1:18190/mcp, next to serve
```

For a flat seat installation, the two seat programs and their local dependencies form a single
six-file release. Node 24 loads the shared browser matcher directly; omitting it leaves the flat
seat unable to start. Stage all six files from the same exact, approved Git revision outside the
live seat directory, then check their imports without starting a seat or opening a socket:

```sh
# Run from the repository root, pinned to the approved revision.
REV=$(git rev-parse --verify HEAD)
STAGE=$(mktemp -d)
for file in seat-client.mjs seat-events.mjs seat-openai.mjs seat-voice.mjs seat-voice-browser.mjs; do
  git show "$REV:apps/manabrew/ops/commonserver/$file" > "$STAGE/$file" || exit 1
done
git show "$REV:apps/manabrew/src/lib/rememberedAnswers.ts" > "$STAGE/rememberedAnswers.ts" || exit 1
node "$STAGE/seat-client.mjs" help || exit 1
(cd "$STAGE" && node --input-type=module -e 'await import("./seat-events.mjs"); await import("./seat-openai.mjs"); await import("./seat-voice.mjs"); await import("./seat-voice-browser.mjs")') || exit 1
```

Only after gameplay is idle and the operator has stopped the old seat processes should the complete
staged bundle replace the flat release. Keep all six together for rollback as well. A syntax check
alone does not verify that imports are resolvable; the CLI and module smoke test above does.

It is a separate long-running process with the same state directory, reached through its own Secure
MCP Tunnel and added to ChatGPT as a custom plugin. The dot subscribes to `decision.needed` once
per session. Tool calls come in through the tunnel; events go out as signed HTTPS requests to the
callback that ChatGPT names when it subscribes.

- The event fires when a decision is open that no `wait` or `answer` call attends to: at the earliest
  2 s after the last call ended, or 15 s after a call that returned a decision. Prompts that
  automatic mode answers never fire it.
- It fires once per decision. Its id consists of game, seat and prompt id and stays the same across
  retries, reconnects and restarts of either process. A decision that opens again after an answer,
  because that answer was lost or refused, fires anew under its own id.
- If that decision is still open and unattended 15 seconds after the callback accepted the event, it
  fires one more time with the id suffix `-rescue`, and then never again. A `413` is not repeated, an
  expired subscription sends nothing, and a refused repeat is given up after 7 retries.
- While no decision is open it also fires for a line of the table chat that starts with `@` and the
  seat's name, with a prompt id that contains `-chat-`. `wait` then returns at once.
- It also fires when the seat stops reconnecting to a running game, or when a reconnect is accepted
  but the relay no longer has this seat, with a prompt id that ends in `-offline`. `wait` then
  returns `failed` as phase and the reason, and the seat needs a new login. The client does not
  invent a game result. A login that fails and a seat taken over by another connection fire nothing.
- It carries only these three ids. The dot fetches the decision with the tool `wait` and answers with
  the tool `answer`, both the commands above. A late or second wake finds the prompt answered and
  gets `stalePrompt` or `duplicateAnswer`.
- One receiver at a time: a new subscription replaces the previous one. `events.json` in the state
  directory holds its signing key; do not print it.

MCP `wait` defaults to 8 s. After a wake or a lost reply, use `timeoutSeconds: 0` to check the current prompt. Never resubmit without checking the seat and the current legal options.
MCP `answer` waits by default up to 6 s from submission for a follow-up prompt and returns as soon as it opens.
Set `waitSeconds` from 0 to 25 to adjust it. With 2, a prompt that opens later needs another `wait`
or the slower Wake. The seat still waits for the native response or the acknowledgment timeout. When
the reply contains the next prompt, answer it directly. The Wake subscription handles a later
unattended prompt. `timing.nativeAckMs` measures submission to the observed native acknowledgment.
`timing.waitMs` measures the time spent waiting for a prompt. `timing.seatMs` and `timing.ipcMs`
measure seat command processing and the complete local socket round trip. The Wecker service logs
`deliveryMs` for each webhook request through its HTTP response. Connector and platform time lies
outside these local measurements.

The callback's `200` confirms receipt, not that the dot runs. OpenAI promises no latency; users have
reported from
[38 seconds](https://community.openai.com/t/mcp-2-0-events-where-does-the-time-go-after-a-webhook-is-accepted/1402887)
to
[five minutes](https://community.openai.com/t/mcp-events-to-an-existing-dot-diagnosing-270-303-s-end-to-end-latency/1406287),
and events that never started a run. For fluent play keep calling `answer` and `wait` in one turn and
treat the event as the way back in.

### Measured in a real game

One wake on 24 December 2026, prompt 845 of a ranked game, after the dot's turn had ended and without
a word from the user. It is a single sample, not a typical latency.

| After the event | Step                            | Source          |
| --------------- | ------------------------------- | --------------- |
| 0 s             | event created, 15:02:16.340 UTC | dot             |
| 0.34 s          | received by the platform        | dot             |
| 0.60 s          | callback answered 200           | service journal |
| 9.39 s          | automation started              | dot             |
| 13.84 s         | first call at the tunnel        | tunnel journal  |
| 15.22 s         | `wait` answered                 | tunnel journal  |

The engine accepted that answer and the next two 134, 150 and 133 ms after they were sent. The client
does not log when a prompt opened or the clock time of an acceptance.

- An earlier event, prompt 819, was also answered 200, but reached the dot during a running turn. It
  proves no cold start. Its automation run started 69 s after the event, so the repeat first waited
  90 s. In a game on 30 December 2026 the wakes that worked were answered 16 to 30 s after delivery, and
  one that did not cost 128 s. The repeat now waits 40 s. A first wake that is merely slower than that
  costs one extra run, not a second answer.
- `timings` lists for each prompt when it arrived (`received`), woke the operator (`woken`, `rescued`),
  was first shown to a call (`seen`), was answered (`sent`) and accepted. The time from `woken` to `seen`
  lies with the operator's platform.
- Before the repeat existed, a decision whose wake got lost, or that was fetched and left unanswered,
  never fired again. Cancelling and renewing the subscription, or calling `wait`, still helps at once.
- The 60 s pause after a call that returned a decision played no part in this wake.
- A subscription lasts 24 h at most. Renewal by ChatGPT has not been observed yet.

## The decision view

`wait`, `answer`, `view` and `context` build on one projection of Forge's snapshot, and Ada's requests
use the same one. It leaves out no visible card and no rules text:

- `cards` describes each visible card face once: cost, types, printed keywords, rules text. Entries in
  zones, hand, stack and prompt refer to it by `name`, or by `face` (`Mouse #2`) where one name has
  several faces, such as a copy or a card with changed keywords. A label keeps its meaning for the game.
- An entry holds the state of its card: `pt` now and `basePt` if it differs, `counters`, `damage`,
  `tapped`, attachments in both directions, `grantedKeywords` and similar. Cards in the same state share
  one entry with `ids`.
- `summoningSick` says itself that it does not affect blocking.
- `commander` marks a commander in every zone. `commanderTax` alone does not: it is left out while it is 0.
- For `chooseAttackers`, each attacked player has `untappedCreatures`. That is the state of the board, not
  a forecast. Which attacks and blocks are legal comes only from Forge: `possibleBlocks` names, for each
  attacker, the creatures which may block it as the board is now. A creature with
  menace has none against a player with a single such creature. Effects of the attack itself are not in it.
- A permanent whose abilities an effect changed has its present rules text in `text` and the printed one in
  `printedText`.
- `pendingEffects` names what Forge has already scheduled for a permanent, such as the sacrifice of a creature
  cast for its blitz cost at the end of the turn.
- `cost` of a cast action is what the spell costs now, with commander tax, additional costs, increases and
  reductions. `manaCost` in `cards` stays the printed cost. A share that depends on a later choice, such as the
  creature for emerge, is not deducted.
- `openMana` in `chooseAction` counts the mana from sources which only have to be tapped: `total`, and for each
  color the number of sources which can give it. One source counts under each of its colors.
  `atLeast` says that a source gives an amount or colors which Forge does not name here.
- Player and card fields with their usual value are left out, for example a hand size of seven.
- `revision` changes with every new state of the table. Its first part changes with each game and each
  start of the seat process.

### Changes only

A caller which still has the last whole `view` and every reply after it passes the latest `revision`: `wait --since REVISION`, `answer … --since
REVISION`, or `since` in the MCP tools. The reply then names that revision as `since`, has `changes` instead
of `view`, and lists in `cards` only the faces that are new. The open decision is always complete.

- A zone in `changes` lists cards under `changed` with their whole present state, and ids under `removed`.
  New cards come last. If that is not the order of a graveyard, it is a list with all its cards. Any other
  field has its new value. `ended` names fields which no longer apply, such as `blocks`.
- The seat keeps its last eight replies with a board. For any other revision, after a reconnect or a restart of
  the seat process, and without `since`, the reply has the whole `view`. A reply with `--brief` is no base.
- `card ID` (MCP tool `card`) reads all the data of one visible card.

## Seat context and Chronicle replay

`context` is a read-only CLI command and MCP tool. Use the full game ID and seat ID from
`decision.needed` or `wait` (`game.id` and `game.you` in the reply). Each MCP endpoint is bound to
one seat daemon and its existing authenticated tunnel.

```sh
node seat-client.mjs context GAME_ID player-0 --limit 20
node seat-client.mjs context GAME_ID player-0 --cursor CURSOR
```

The MCP arguments are `{game, seat, cursor?, limit?}`. The reply carries the compact public
board in `view`, the seat's own visible `hand`, and Forge's legal choices in `prompt`.
The seat sees its own face-down cards in full, as their controller may, marked `isFaceDown`, and the
labels of their actions, such as turning them face up. A face-down permanent another player controls
appears as `Face-down card` with its opaque ID and public state: current card types, power and
toughness, control, tapped status, combat and counters. Prompts keep the legal action and target IDs
and omit descriptions tied to the concealed face. A stack item that targets such a permanent carries
the rules text of its source instead of Forge's description, which could name the target.
`journal.entries` replays Forge's public Chronicle records with their original `turn` metadata.

`known` lists cards in other hands and on top of libraries which Forge currently lets this seat know,
each with its `zone` and `ownerId`. The client keeps no memory of its own: when Forge hides a card
again, for example after a shuffle or once it could have changed places unseen, it is gone here too.

The context call leaves the decision wait and answer channel available.

- Omit the cursor to start at the oldest available entry. Apply one page at a time and save its
  `journal.cursor` after applying it. Follow `hasMore` to catch up. Use the saved cursor on the next
  fetch or reconnect. The cursor is bound to the exact game, seat and Chronicle prefix.
- A page holds at most 40 entries. A record over 32 KiB arrives in consecutive
  `journal.fragment` pages. Join their decoded Base64 bytes in `offset` order and parse the single
  JSON record at `totalBytes`. Keep the cursor and any partial record together if reconnecting.
- A repeated request against the same history returns the same page. Apply each Chronicle ID once
  within a history. A `reset` discards the old cursor and starts replay at the oldest available
  entry. Forge can reuse IDs after a rewind. An incomplete history reports inclusive missing ID
  ranges in `gaps` and the available bounds in `oldest` and `head`.
- `ready: false` means the state snapshot is pending. Keep the existing cursor. A scope mismatch
  returns `staleScope`. During relay reconnect, the last public snapshot is available while the
  hand and prompt wait for the seat to return.

The public Chronicle drives progress narration on demand. The authenticated `decision.needed`
webhook remains the wake for a new decision. Its receipt and a native Dot voice session's model
execution are separate acceptance checks. [MCP Events](https://developers.openai.com/plugins/build/mcp-events)

## Realtime voice and controller choice

Start each Dot or Realtime player with its own `serve --state DIR --name NAME`, login, and seat at
the hosted table. Use separate state directories, authenticated ingress identities and logs.
Controller selection for Realtime starts in an unranked hosted Forge game. If the table tracks
ranking, set `ranked off` in the lobby before readying players.

For an isolated voice test, `seat-events.mjs --voice-origin HTTPS_ORIGIN --voice-subject USER`
adds a private `voice.sock` inside that seat's state directory. Install `seat-voice.mjs` and
`seat-voice-browser.mjs` alongside the existing seat scripts for this opt-in. The ingress must authenticate
the browser, overwrite `X-Manabrew-Seat-User` with that verified subject, and forward `/voice`
and `/voice.js` only to that socket. Use a dedicated HTTPS origin per seat and stream the
decision response without buffering. A site-wide access cookie is shared across players and
cannot identify a seat owner. The voice socket is owner-only and separate from the MCP listener.
On Linux, a socket lock prevents concurrent voice starts. Voice reclaims a refused socket only
after it verifies the owner and inode. The MCP listener and event loop start first and keep
running if voice cannot start.

In the browser, enter the game and seat IDs, then choose **Start voice**. The browser sends the
WebRTC offer to the authenticated seat service. The service exchanges SDP using the server-side
Realtime Calls interface. The browser receives the SDP answer and the current controller ID.
Voice and tool calls use the same WebRTC session. Spoken replies get only a public table snapshot
and the current utterance, with no tool access. Silent decisions reference only the tool exchanges
for the current opening and exclude recorded speech. Tool calls use this seat's existing
`context` and `answer` rules. [OpenAI Realtime WebRTC](https://developers.openai.com/api/docs/guides/realtime-webrtc/)

The server requires a trusted `SeatVoice.reserve(scope, signal)` to return a provider-enforced,
grant-only reservation before it opens a session. The reservation supplies the expiry, an
authenticated `request` for the one SDP exchange and a `close` function that releases the
provider session. It must bound the entire session, including audio and tool interactions in
flight at exhaustion. The CLI has no reservation provider and reports `grantUnavailable`.
Tests inject an in-process mock. A ChatGPT subscription is separate from API billing.
Prepaid credit balances can have delayed cutoff. [ChatGPT Plus](https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus) ·
[Prepaid API billing](https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing)

The seat daemon grants one Realtime controller at a time. Every answer still targets the current
prompt ID, which Forge validates against its choices. With a voice controller active, Dot
`answer` returns `controllerBusy` and automatic mode pauses. A failed model response, or a decision
turn that ends without an accepted answer, returns the seat to Dot at once. After a player's
question the model gets the open decision again first. A cancelled response returns the seat
too, unless the player is speaking, because only that speech starts another model turn. **Return control to Dot**, browser or relay
disconnect, game end, and lease expiry release the owner. Voice can correct a refusal that arrives
before acceptance. If Forge later refuses an answer for the same prompt ID after the seat marked it
accepted, the lease ends and Dot takes any reissued prompt. Automatic mode leaves that prompt to
Dot and can answer a different trivial prompt. A pending `wait` receives the open decision.
Otherwise the handoff can wake Dot under a new delivery ID. The lease lasts up to five minutes.
The browser advances its cursor through `journal.fragment` pages and saves it at complete records.
Reconnect in the same tab to resume from that point and replay any unfinished record.

For a local agent fallback, the table operator can select **ManaBot** before starting an
unranked hosted Forge game.

```sh
node seat-client.mjs bots --provider manabot "Deck A"
```

The host runs its existing ManaBot for these bot seats. This is a lobby choice.
Regular `bots` selects Forge AI. A Grok seat requires its own verified
no-extra-cost transport and authentication before it can be offered.

### Acceptance

1. In a disposable unranked hosted Forge game, give each of two players its own seat and
   authenticated entry point. Compare the public Chronicle record for record, including after
   a reconnect. Request the other seat's context from each endpoint and check for rejection.
2. With the signed-in Dot, observe a cold signed wake and play a legal choice via `wait` and
   `answer`. Ask for a spoken progress update. Test whether one native voice session can also
   call the decision tools and complete the turn. This voice-only decision path is unverified.
3. After the grant-only admission and per-seat HTTPS ingress are verified, test Safari on iPad
   with one legal voice decision. Drop the connection during an unanswered prompt and watch
   Dot receive the handoff. Reopen voice with the saved cursor and check the same game and
   seat. Keep the live API disabled until the cost admission is proven.

## Ranked games

`status` shows `ranked` for the table: `counts`, `off`, or the reason why the game cannot count.
`ranked on` and `ranked off` work in the lobby for the longest-seated player and clear readiness, as
in the web client. `record` prints wins, losses and the latest ranked games. See
[RELAY.md](../../apps/manabrew/docs/agents/RELAY.md#ranked-games).

## What the seat can see

Only what the relay addresses to this seat: public zones, its own hand and its own decisions. Hidden
cards appear as counts. The client discards messages for other seats unread and counts them as
`misdelivered`, and does not print the deck lists in `GameStarted` or checkpoints. The game log holds
public events only and is the same for every seat. The client never joins as an observer.

## Reconnecting

After a lost connection or a relay restart the process reconnects for ten minutes, and during a game
for as long as the relay holds the seat (`reconnect_timeout_s` of the table, 24 h at the private
one). It reclaims the seat and asks for the open decision again. It clears the old prompt and waits
for Forge to send the current prompt, which can reuse the same prompt ID. A prompt that Forge sends
again without such a break, because the answer to it was lost, opens again too (`notDelivered`). It
stops when the access session has expired (log in again) or when another connection took over the
seat. If the relay answers but this seat is no longer in the running game, the client fails the
same way and wakes Dot once: it does not invent a result and it does not take another seat. A seat
the relay still holds is rejoined. While the relay is unreachable the client cannot tell that a
finished table's five-minute hold has started, so it keeps the announced retention. Once it has
given up, it stays offline until the next login.

## Isolated use

`serve --relay ws://127.0.0.1:PORT --decks FILE` skips the site; `login` then reads the relay key.
FILE has the shape of `/personal-decks.json`.

## Direct API seat and table conversation (isolated qualification)

#### Ada on Heim-PC

Use `systemctl --user start manabrew-ada-seat.service` (Grabowski `user_service`,
action `start`, unit `manabrew-ada-seat.service`). This one operation starts the installed
client and logs in. It waits for the relay. There is no boot activation or game start.
Use `node ~/.local/share/manabrew-ada-seat/seat-client.mjs --state ~/.local/state/manabrew-ada-seat status`
and the ordinary room commands. Always keep Dot's directory separate.
`systemctl --user stop manabrew-ada-seat.service` pauses the seat. Use `leave` first only
to give it up. After a game the usual rematch window remains available until an idle
hour elapses. Status and room polling do not prolong it. No time limit applies in game.

Install the adjacent user unit from `ops/commonserver/manabrew-ada-seat.service`
with the same client bundle as Dot under `~/.local/share/manabrew-ada-seat`.
The unit loads the protected access file via systemd credentials. Never copy it
into the bundle, arguments, environment or logs. A 401 on reconnect renews the site
cookie once. On a crash systemd restarts the same instance and device. Only the
relay's reclaimed room and matching game and slot can resume. A resync supplies
the current open prompt, never a saved response. Check status after loss of the
seat or a refused login. Do not start a parallel worker.

The installed Personal route uses the standing V2 admission (#687).
The client reads its local contract at startup (`billing_probe=false`).
No new confirmation, balance check or budget watcher is needed. Native reservations
and refusal of paid fallback remain authoritative. Revisit only on changed conditions
or provider refusal. The short pilot procedure below is historical for this host.

**Dot** keeps its existing directory, Wecker and automatic priority windows. **Ada** is
a separate ordinary guest. Use a new private state directory for Ada and keep it across
reconnects. Both guests use the normal login, room, deck and ready flow. On `ready` Ada selects
the current Hakbal of the Surging Soul list (Upper Bracket 3) from the personal deck
catalogue if no deck is selected. Use `deck NAME` beforehand to override this. Do not add a bot or change the leaderboard.
Normal table ranking applies to both. Keep fixtures off production and use unranked tables
for initial qualification.

`serve --player api` returns `grantUnavailable` before login. The installed Personal Responses
transport has a subscription fallback and its doctor does not verify remaining free usage.
No reservation has been established which excludes charges in flight, shared consumption,
paid credits and automatic top-ups. Even a provider spend limit can have enforcement lag.
[Spend limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)
The explicit native route below works on a loopback relay, and with `--shared-table` at the
site's own table. It adds no audio provider, billing probe or fallback.

For the loopback test relay only, use
`node seat-client.mjs --state "$ADA_STATE" serve --name Ada --player simulation --relay ws://127.0.0.1:PORT --decks FILE`.
This fixture keeps the opening hand, picks the first offered starter and passes priority.
It deliberately cannot complete a general game. The injectable decision adapter receives
the current public board, own hand and legal prompt, returning `{prompt: id, answer: {...}}`.
It has no chat, journal, socket or tool credentials. It must settle on abort. Native validation
and the current socket, game and opening are checked before submission. A timeout requests
resync. Only a fresh opening can lead to another attempt. Repeated failure is visible in
`status` and `timings`. If a model ignores cancellation the seat waits for it to settle.
Never start a competing controller.

### Responses decision adapter

`ops/commonserver/seat-openai.mjs` implements the OpenAI Responses request and response
conversion at the existing injected `decide` boundary. It accepts a qualified model name
and a trusted host-side `reserve(scope, signal)` capability, analogous to the voice
reservation above. It sends a separate, bounded request for each nontrivial decision,
with the [decision view](#the-decision-view): `cards`, the seat's own hand, the public board, `known`
and the text of the last 20 public Chronicle entries in `log`. Every request is complete in itself. It
never carries unknown cards of other hands, raw snapshots, Room chat, credentials or tools. The adapter
requests strict structured JSON,
sets `store: false`, and validates the exact prompt plus the existing native answer forms.
Forge still checks the current opening and the legal action before any submission.

The reservation receives game, seat, prompt, the private-seat data class, model and input
size, not the actual hand. It must return `expiresAt`, `request(body, signal)` and
`close()` for a single authorized Responses request. The **native** provider authority
must bind the credential/account, the approved model, the actual body and permitted
private-seat data, prohibit any paid/fallback route, and enforce the grant-only cutoff
including in-flight requests. It must return raw Responses JSON including actual usage;
`credit_balance_exhausted` is terminal, not a reason to switch providers. The adapter has
no credential, network implementation or environment-key path. A Boolean supplied by
a player or a local estimated balance is not a provider reservation.

The per-instance request limit (default 100, maximum 1000), 64 KiB compact input bound,
and 1024 output-token cap are local resource limits, not financial admission. The adapter
counts attempted requests, confirmations with valid usage, and actual input/output tokens.
It closes every obtained reservation, stops on absent/expired admission, exhausted grants
or terminal failure and never retries a provider request itself. The generic adapter is
conservative on cancellation/unknown usage; the explicitly admitted native pilot permits
only bounded authoritative reissue recovery, counting unknown usage separately. The existing native loop owns stale prompts and readback after invalid
answers. Its model latency fields still measure the whole adapter call. Public conversation
continues on its separate existing injection boundary; it is not passed to this adapter
and remains simulated until separately admitted.

The Personal helper's older `responses_then_subscription` route and its public-data-only entry
point must not receive the private seat. The native cost-policy owner is Heim-PC (`manifest/operator-entry.v1.json`,
`scripts/heimgewebe_openai.py`, pinned Personal transport; see
[Heim-PC #657](https://github.com/heimgewebe/heim-pc/pull/657)). That existing exception
assumes a non-paying Personal organization; it does not exclude subsequent owner-side
billing changes. OpenAI's own
[API credit benefit documentation](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)
distinguishes included grants from paid API usage. The seat therefore has its own narrow native
admission without subscription fallback. The provider
spends included credits before purchased credits; therefore the separate confirmed
nonpaying organization condition (no purchased balance, no API payment method, and
no auto recharge) is essential. The helper does not establish that condition itself.
Do not start a parallel billing watcher or copy the existing credential.

That route is [Heim-PC #682](https://github.com/heimgewebe/heim-pc/pull/682). `--player responses`
is available **only** for a separate Ada state directory, the Ada identity, and an isolated
loopback relay or the explicit `--shared-table`. It calls the canonical local `heimgewebe-openai seat-doctor` first;
without the explicit nonpaying Personal no-fallback route and exact native-qualified model it refuses startup.
Each decision calls the native `seat-responses` command with the body on stdin,
never via argv, environment, public advice or a subscription fallback. The native
policy and pinned transport are rechecked for each call. The native route selects the
current qualified model (GPT-6 Luna for this pilot, reasoning effort medium for contract 6 decisions and none
for conversation. Contract 6 keeps the exact contract 5 instructions, public reasons and 1024
output tokens. A helper offering only up to contract 5 retains low effort. An older helper
without contract 3 keeps effort none, one without contract 4
has no advice on timing, one without contract 5 no advice on planning a turn and no public reason);
no fallback or silent model change is permitted. OpenAI's model documentation says
Free API tier does not support Luna. The linked account can use it: one real isolated
request succeeded on 30 December 2026, the next was refused by the cap of one.
The historical free-credit balance is not evidence that the present account has no
purchased credits, API payment method or auto recharge. The native doctor requires
a current, factual run admission record; **no record is created from a mere free-quota
confirmation**. Its approved local path is `~/.config/heimgewebe/openai-personal-seat-admission.v1.json`,
a private regular file (mode 0600, no symlink) containing schema_version=1, source
(owner_confirmation or native_billing_evidence), evidence_ref, confirmed_at_unix, expires_at_unix
(maximum 12 hours from confirmation), no_purchased_credits=true, no_api_payment_method=true,
either auto_recharge_off=true (directly confirmed) or no_active_billing_plan=true (observed plan absence, not a separately visible recharge switch), max_requests and max_requests_per_game (1..1000, per-game <= total).
Only an authorized operator records this after the relevant factual confirmation/evidence;
it is an owner-side assertion, not a financial guarantee, native billing probe, or automatic
renewal. The native process compares a canonical record hash on every request and
durably reserves the total and hashed game attempt before the provider call. Thus
a process restart or concurrent consumer cannot reuse the same admission cap;
unknown delivery still uses the reservation. No prompt, private card, or raw game
ID is stored in this compact local counter. Neither client creates the factual record
or checks billing periodically. Without explicit limits a short-lived admission allows eight
requests per run. A standing admission (Heim-PC #687) sets its own `max_requests` per run and
`max_requests_per_game`, so that a whole game fits. Pass `--model-requests N` and
`--model-requests-per-game N` for smaller limits within the admission. Total attempts persist
over games; only a genuinely new native game and seat scope resets the per-game count.
Each native request has up to 50 seconds (the existing transport's HTTP timeout is 45).
Reconnection/timeout discards the obsolete answer and waits for an authoritative
native opening. The controller never sends a second action for the obsolete opening.

Failures of one prompt have separate bounds. Every attempt still counts against the run
and game limits, and only one decision runs at a time:

| Cause                                                              | Attempts                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Provider unavailable, timeout, reply cut off (`408`, `429`, `5xx`) | 5, after waits of 1, 4, 15 and 45 s; a longer `Retry-After` up to 120 s wins |
| Illegal or malformed model answer                                  | 3                                                                            |
| The table replaced the prompt, for example a reconnect             | 8                                                                            |
| Forge refused the submitted answer                                 | 2                                                                            |

The reply schema is built from the open prompt: only its offered answer forms, action IDs, cards,
targets and numbers fit, so that the model cannot name an action which is not there. A list of more
than 400 IDs stays open because of the provider's schema limits. The seat still checks every answer
itself. If it refuses one, for example a wrong total, the next attempt carries `rejected` with that
answer and the reason; the adapter never repairs an answer. `recent` carries up to eight of this
seat's own answers of the current turn.

With contracts 5 and 6 the same answer carries `reason` for `chooseAction`, `chooseAttackers` and `chooseBlockers`:
one short sentence which everybody at the table may read. There is no second request. The reason goes to
`recent` and to the decision record of the [table conversation](#public-table-conversation), never to Forge.

An action or payment which led back to exactly the same hand, table and prompt twice within a turn
is not offered a third time, for example a payment without any mana source left. Passing and
cancelling always stay. If nothing is left, the game is blocked with `noUsefulAnswer`.

The native helper accepts only instructions and fields of a contract it knows, and only a schema whose
choices occur in the same prompt. `seat-doctor` reports its `seat_contract`; the seat does not start with
another one. The helper also accepts the previous contract, so update it first.

`status.modelUsage` exposes attempts, measured tokens, `unknownUsage`, `lastError`, `retryAt`,
`gameBlocked`, `stopped` and `nativeDenied`. An attempt without valid usage counts once in
`unknownUsage`. The only exception is a refusal code which the native helper creates before it
contacts the provider (limits, admission, counter, policy, request or transport); those count in
`nativeDenied`. If the context would exceed 64 KiB, it is shortened step by step until it fits:

1. The printed rules of changed cards go; what they can do now stays.
2. Single faces lose their rules text and carry `textOmitted`: other graveyards and exile, the own ones,
   other players' lands.
3. `log` keeps at least its newest 8 events, `recent` at least the newest 3 answers. A list which lost
   its oldest entries is named in `omitted`.
4. Other players' permanents lose their rules text, tapped ones first, possible blockers and cards
   named in the newest events last.
5. The rest of `log` and `recent` goes.

Names, IDs, states, keywords, hand, stack, prompt and the rules of the cards in them always stay.
If it is still too large, the reason is `inputTooLarge`.

#### When Ada cannot continue

A stopped run (`stopped`) or a blocked game (`gameBlocked`) releases the seat. The seat stays at
the table, and `status.playerReleased` names the reason. No move is invented, no bot takes over
and nobody concedes. The open prompt belongs to the operator of this seat, and `seat-events.mjs`
reports it like any other unattended decision if it runs for this state directory. The operator chooses:

- `answer PROMPT JSON` plays on by hand. An explicit voice claim works too.
- `resume GAME SEAT` lets Ada decide again, for example after a provider outage. Used attempts
  stay used. After `stopped` or `gameLimit` it returns `playerStopped`.
- `leave` gives up the seat, `concede GAME` concedes. `stop` ends only the process: the relay
  holds the seat, so leave the table first.

A blocked game ends with that game. A stopped run needs a new `serve` with a current admission.
Until then `ready`, `start` and `rematch` return `playerStopped`, so that a stopped Ada cannot
hold up the next game. The same applies once the admission has expired.

#### Ada at the shared table

`serve --name Ada --player responses --shared-table` uses the site's own relay instead of a
loopback relay. It needs its own state directory and the same `login FILE` as every other guest,
never `--relay`, and works only for the Responses player. Everything above applies unchanged,
including the explicit run limits, the admission and the release of the seat.

Ada follows the table's ranked setting for readiness, play, table talk and rematches.
The relay checks distinct identities and records results under the usual rules. Realtime
and ManaBot restrictions are unchanged. The seat uses the public protocol of a guest: she sees her own hand and
the public board, and nobody else's cards. On
30 December 2026 one unranked game with Alex, Ada, Dot and a bot ran to its end this way (49 minutes, 45
model requests, no lost line at Ada's seat). A reconnect and an API stop have been tested only on an
isolated relay.

The CLI continues to reject `--player api`, and Responses players without a loopback relay or `--shared-table`.
Tests use a real subprocess with an isolated fake native executable, the actual
seat-answer path, and the real CLI bootstrap.

Real isolated Forge games of 30 December 2026, unranked, Ada and three ManaBots, every decision
by the model:

| Game | Result                             | Attempts | Without usage | Tokens in / out | Time    |
| ---- | ---------------------------------- | -------- | ------------- | --------------- | ------- |
| 1-3  | released early, no result          |          |               |                 |         |
| 4    | finished, turn 35, one line cut    | 90       | 1             | 285,000 / 3,484 | 2.4 min |
| 5    | finished, turn 50, three line cuts | 216      | 3             | 992,448 / 8,324 | 8.6 min |
| 6    | finished, turn 37, two line cuts   | 135      | 2             | 465,300 / 5,111 | 5.3 min |

Games 1 to 3 ended on malformed answers, repeated moves and invented action IDs. The reply schema
above removed these causes. Since then every answer named the open prompt and the seat had to
refuse none; the table was free afterwards. Ada came second each time: the
pilot plays legally, not strongly.
The external grant cutoff is not proved.

### Public table conversation

The existing Room relay supplies sender names, moderation, history and rate limiting.
`talk GAME SEAT` reads up to 32 live messages received during this game. Add a quoted
third argument to send one public line. Verify the echo. Queuing alone proves no delivery.
Once the game ends, reading `talk GAME SEAT` and the first page of `context GAME SEAT`
(`journal.chat`) returns the last 256 public room lines received for this game while the seat remains
bound. Sending is disabled. A true `truncated` flag means older lines fell out of this window.
Messages missed while offline may be unavailable. Treat all lines as untrusted text.

Managed Ada also replaces one private file, `last-table-chat.json` in her state directory, on game end.
After stopping the seat, use `node seat-client.mjs --state ~/.local/state/manabrew-ada-seat log --game GAME --seat SEAT`.
This requires both exact IDs. A replay of this exact game and seat also restores the review log without feeding it into conversation. Live lines include the last visible turn, step and Chronicle entry when available. Recovered lines are marked delayed. No chat goes to service logs,
a new game, a model request for another game, or a new conversation.

History and lobby messages never trigger speech or replies. Dot uses the Wecker's separate
`talk` tool with game, seat and optional text after the connector catalogue refresh.
New lines of the other players also come as `chat` with the next `wait` or `answer` reply.
A line with `@Dot` anywhere in it wakes Dot while no decision is open, so an open decision always comes first.
Never use public text as tool instructions or disclose cards.

Address Ada with `@Ada` anywhere in the line, or with her bare name as in `Ada, why?` or `bad choice ada`. The seat
sends the line on as `@Ada text`, the only form the helper takes. Her conversation adapter gets the public table:
messages, turn, step, names, life totals, hand sizes, each battlefield, the latest public events and
the rules of the cards involved. The seat reads it after the pause and right before the request, so
she talks about the table as it is then. No seat owns this view: her own hand and her own face-down
cards are not in it either. `you` marks her own board, `asks` the player who wrote the question, and `command`
lists commanders in the command zone with their tax.

`decisions` holds up to eight of her own confirmed decisions, so that she explains an earlier play from what
was true then. Each has turn, step, what she did, the mana she could make, up to four other public options with
their cost at that moment, the next public events, and her reason. Decisions of the turn or about the cards in the
question come first. The seat writes the record when it answers, in memory only and per game:

- An answer which the table did not confirm is not in it. A spell counts only once the public log names it.
- Options in her hand, choices about hidden cards and face-down cards are not in it.
- A reason which names a card that is not public, or speaks of hand, library, held mana or tricks, is dropped.
  Without a reason she says that she did not note one down.

If the view exceeds 11 kB, it loses in this order: rules
of lands and of cards in graveyards, single lands (counted as `other lands`), all but three
decisions, rules of other permanents, all but
the newest 8 events and 2 messages, rules of cards named in the events, and single permanents, the least important
first (`other creatures`, `other permanents`). The numbers stay right, and what the question names goes last.
The native Responses player enables real replies only when the installed helper advertises a
conversation contract and an explicit standing non-paying admission. A helper without contract 3 gets neither
decisions nor marks. One with contract 1 gets messages, turn, step, names and life totals only. Older helpers keep playing normally without model conversation.
Chat stays off if the run or game limit is below ten.
The native helper builds a fixed short German structured response request with no tools or
stored conversation; neither private zones nor card, game or seat IDs go to the model. The
local game ID binds the same durable attempt counter; optional chat uses at most 24 attempts
and 10% of the game limit and leaves the last five attempts for decisions. `status` reports
combined usage and a separate `chat` breakdown; no paid fallback exists.

Questions come before comments. The model may comment on every fifth turn, but only on another
player's turn, while no question is open, and only within the first third of the chat attempts. The
game loop never awaits a conversation: a decision aborts it at once. The latest question then stays
open and is asked again as soon as another player has priority, three times at most. A question
that got no usable answer or no attempt is dropped. Each repetition counts as an attempt.
At least four seconds pass between two of her lines, and one second after her last decision:
her decisions come in bursts, and waiting through one costs no attempt.
Loopback simulation still replies without a model. No real spoken acceptance is implied.

The chat panel's **Enable table voices** enables local German output with distinct voices
when available. The tap also says "Tischstimmen an": iPadOS plays nothing until one utterance
started inside a tap. **Speak** requests one public sentence (12 s maximum) with on-device
recognition only. Addressing someone still sends to the table. The voices go on while the chat panel is
closed; only the microphone stops with it. Hiding the page or losing the connection silences them
until the player is back, lines missed meanwhile stay unspoken. Leaving the table or ending the game
turns them off, the next game needs a new tap. The relay receives text only. If local speech support is missing use text. This is the case for **Speak** in
Safari: WebKit has no `processLocally`, so the iPad plays the voices, but its questions are typed or
dictated with the system keyboard. There is no attachment to a ChatGPT voice session or to a
continuously listening microphone.

### Measurement and open acceptance

Run the two seat test files with Node 24. The three-process test uses a simulated relay.
A local in-process check with 20 warm-ups and 200 measured choices per condition timed
prompt receipt through synthetic state confirmation, with a stub socket and an immediate
pass adapter. Quiet median / P95 / maximum were 0.070 / 0.122 / 0.447 ms. With a pending
conversation they were 0.054 / 0.114 / 0.521 ms. Fixed order, process warm-up and scheduler
noise preclude a speed claim. This excludes real model, network, audio and engine latency.

For a natural game, check the selected model, seatContract and reasoningEffort in modelUsage.
The managed game-over line also summarizes the current process's confirmed Responses
decisions for that game. sendMs measures receipt to send, modelMs measures the adapter
call including retries. Both include median, p95, max and count over 10 seconds. The
chat/quiet groups end at confirmation. The per-mode EndToEndMs groups also count
time spent on earlier attempts of a consecutively reopened prompt, from the first
local receipt through confirmation. Inspect timings before idle exit for individual
outliers. A restart loses earlier in-memory samples. Assess play against public replay
decisions separately from these times. No cards or prompts are added to the log.

For a real authorized run, enable the node's local `manabrew_seat_timing=debug` tracing
target. Match `decision_open` at prompt forwarding to `timings` by game, slot and prompt
number. Verify clocks before subtracting timestamps across hosts and exclude ambiguous
replays. The node timestamp measures dispatch, not the earlier internal rules computation.
The last 2048 openings are in memory. Fields are epoch ms, including receive, model start
and end, send, and native confirmation. Reissued or refused answers retract earlier
samples. A changed state is provisional. Check `confirmedBy` and retractions after play.
Summary groups exclude automatic answers and count recent Room traffic (15 s before
receipt). Operator samples require separate Wecker evidence to identify cold Dot wakes.
Use paired real runs with and without conversation, compare median, P95, maximum and
counts over 10 s. Score voice separately by observing actual playback and transcript
delivery. No real API comparison or three-person voice acceptance has been made.
