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
node seat-client.mjs rooms
node seat-client.mjs join ROOM_ID
node seat-client.mjs decks
node seat-client.mjs deck "Deck name"
node seat-client.mjs ready
```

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
- Mana: `{"type":"pay","auto":true}` taps lands into the pool, the next `pay` spends the pool. The
  form in `prompt.answer` is always the one that applies. `noEffect` means that the engine returned
  the same decision; for mana it usually means the cost cannot be paid, so cancel.
- The engine asks for targets one at a time. An empty `chosen` ends the selection.

### Passing

A plain `{"type":"pass"}` passes once. `{"type":"pass","to":"nextStop"}` and `"to":"endTurn"` are the
two pass buttons of the web client with its default stops: main phases and attacks on the own turn,
the end step on other turns. The engine still asks when something can be answered on the way.

### Automatic and full control

`mode full` (default) hands every prompt to the operator. `mode auto` applies the rules by which the
web client answers a prompt itself: passing when nothing except mana can be activated, the only legal
target, color, number or selection, a single recipient of combat damage, reveals and rolls. The
choice is stored with the seat. Everything with a second legal answer, every optional cost and every
prompt type the client does not know goes to the operator.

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

## Waking the operator

`wait` and `answer` only help while the operator's turn is running. Once a turn has ended, nothing
in the seat client can start a new one; that needs an event input of the operator's platform.
`seat-events.mjs` serves the one that ChatGPT dots have,
[MCP Events](https://developers.openai.com/plugins/build/mcp-events):

```sh
node seat-events.mjs --port 18190          # MCP on http://127.0.0.1:18190/mcp, next to serve
```

It is a separate long-running process with the same state directory, reached through its own Secure
MCP Tunnel and added to ChatGPT as a custom plugin. The dot subscribes to `decision.needed` once
per session. Tool calls come in through the tunnel; events go out as signed HTTPS requests to the
callback that ChatGPT names when it subscribes.

- The event fires when a decision is open that no `wait` or `answer` call attends to: at the earliest
  10 s after the last call ended, or 60 s after a call that returned a decision. Prompts that
  automatic mode answers never fire it.
- It fires once per decision. Its id consists of game, seat and prompt id and stays the same across
  retries, reconnects and restarts of either process.
- If that decision is still open and unattended 90 seconds after the callback accepted the event, it
  fires one more time with the id suffix `-rescue`, and then never again. A `413` is not repeated, an
  expired subscription sends nothing, and a refused repeat is given up after 7 retries.
- It carries only these three ids. The dot fetches the decision with the tool `wait` and answers with
  the tool `answer`, both the commands above. A late or second wake finds the prompt answered and
  gets `stalePrompt` or `duplicateAnswer`.
- One receiver at a time: a new subscription replaces the previous one. `events.json` in the state
  directory holds its signing key; do not print it.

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
  proves no cold start. Its automation run started 69 s after the event, so the repeat waits 90 s. A
  first wake that is merely slower than that costs one extra run, not a second answer.
- Before the repeat existed, a decision whose wake got lost, or that was fetched and left unanswered,
  never fired again. Cancelling and renewing the subscription, or calling `wait`, still helps at once.
- The 60 s pause after a call that returned a decision played no part in this wake.
- A subscription lasts 24 h at most. Renewal by ChatGPT has not been observed yet.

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

After a lost connection or a relay restart the process reconnects for up to ten minutes, reclaims
the seat and asks for the open decision again. It stops when the access session has expired (log in
again) or when another connection took over the seat. After ten minutes without the relay it gives up
and stays offline until the next login.

## Isolated use

`serve --relay ws://127.0.0.1:PORT --decks FILE` skips the site; `login` then reads the relay key.
FILE has the shape of `/personal-decks.json`.
