# Seat client

`scripts/seat-client.mjs` lets a machine-operated guest hold one ordinary human seat without the
graphical client. It speaks the existing relay and Forge seat protocol, contains no engine and
decides nothing: it prints the open decision as JSON and sends the answer it is given. It needs
Node 24 and no packages.

`serve` is the long-running process that owns the connection. Every other command is a short call
to it over a private Unix socket and prints one JSON line: `{"ok":true,"result":…}` or
`{"ok":false,"error":{"code","message"}}` with exit code 1.

## Starting

```sh
node scripts/seat-client.mjs serve --name Dot      # as a background job
node scripts/seat-client.mjs login FILE            # FILE holds the site access password
node scripts/seat-client.mjs rooms
node scripts/seat-client.mjs join ROOM_ID
node scripts/seat-client.mjs decks
node scripts/seat-client.mjs deck "Deck name"
node scripts/seat-client.mjs ready
```

The player who has been at the table longest chooses the format and starts the game: `format
Commander` first, because it clears readiness, and `start` when everyone is ready.
Stop the process with `leave` and `stop` after the session. A connected seat counts as a connected
human, so it blocks automatic releases.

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
node scripts/seat-client.mjs wait --timeout 50             # returns when a decision is open
node scripts/seat-client.mjs answer PROMPT_ID '{"type":"act","actionId":"…"}'
```

- `prompt.input` lists the legal options, `prompt.names` resolves the ids, `prompt.answer` lists the
  accepted answer forms. `card ID` prints the full data of one visible card.
- `answer` waits for the next decision of this seat (`--wait`, default 20 s) and returns it, so one
  call per decision is enough. `--brief` omits the board.
- Mana: `{"type":"pay","auto":true}` taps lands into the pool, the next `pay` spends the pool. The
  form in `prompt.answer` is always the one that applies. `noEffect` means that the engine returned
  the same decision; for mana it usually means the cost cannot be paid, so cancel.
- The engine asks for targets one at a time. An empty `chosen` ends the selection.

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

## What the seat can see

Only what the relay addresses to this seat: public zones, its own hand and its own decisions. Hidden
cards appear as counts. The client discards messages for other seats unread and counts them as
`misdelivered`, and does not print the deck lists in `GameStarted`, the game log or checkpoints. It
never joins as an observer.

## Reconnecting

After a lost connection or a relay restart the process reconnects for up to ten minutes, reclaims
the seat and asks for the open decision again. It stops when the access session has expired (log in
again) or when another connection took over the seat.

## Isolated use

`serve --relay ws://127.0.0.1:PORT --decks FILE` skips the site; `login` then reads the relay key.
FILE has the shape of `/personal-decks.json`.
