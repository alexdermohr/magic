# Commonserver Manabrew frontdoor

The public site `https://magic.commonthing.net` terminates TLS at the existing
Commonthing Caddy ingress (heimgewebe/commonthing#2261). It forwards only to
`/var/lib/manabrew-frontdoor/http.sock`; the ingress mounts the **directory**
`/var/lib/manabrew-frontdoor` read-only, not the socket inode, so a gateway
restart does not invalidate the ingress mount.
The Magic-owned gateway has no public TCP listener and protects the entire app,
including the offline manifest, personal decks, configuration and multiplayer
WebSocket. It proxies the separately deployed web release on
`127.0.0.1:18087` and relay on `127.0.0.1:19443`. The app's runtime relay
host must be `wss://magic.commonthing.net/__relay` with port 443; regenerate
the offline manifest after changing runtime configuration.

The small shared-player access gate uses Caddy's built-in bcrypt Basic
authentication on `/auth/manabrew-access` only. It issues a random bearer
cookie with a 30-day browser lifetime (Secure, HttpOnly, SameSite=Lax).
The relay also requires the exact public WebSocket Origin. The existing service worker already excludes `/auth/` from cache routing.
Each start of the installed app while the cookie is valid renews it for 30 days.
Users with a complete offline cache can still play offline after it expires.
An installed app has its own cookies and no address bar, so the installer page
shows the login itself when the gate refuses the manifest. The gate marks its own
401 with `X-Manabrew-Site-Access: required`, so neither an account error nor an
outage asks for this password; deliver the gateway before the web release. For that, exactly three
files of this public repository are served without a cookie, and never as a
page navigation: `/offline-setup.html`, `/offline-sw.js` and
`/deck-storage-codec.js`. An app that was installed before this login existed
gets it the same way and keeps its decks and offline files.
This is an app-scoped group credential, not an individual account or an
identity provider. Rotation of the cookie invalidates all existing online
sessions. Offline copies already installed on a device cannot be revoked
remotely. Do not rely on this gate for untrusted public distribution.

## Provisioning and operation

Use the operator's approved secret provisioning path to install
`/etc/manabrew/frontdoor.env` as a root-owned mode-0600 file. It must contain
`MANABREW_ACCESS_HASH` (bcrypt cost 10–12; hash of a separately delivered
random, strong player password) and `MANABREW_ACCESS_COOKIE` (64 lowercase hexadecimal characters
generated from 32 random bytes). Docker Compose 2.30+ is required for raw env-file parsing (the Commonserver uses v5.3.0). No real values belong in this repository,
command arguments, logs, task receipts or PRs. Never replace existing
credentials on an ordinary release update. The entrypoint rejects missing or
malformed values, including bcrypt costs outside 10–12.
The gateway is capped at 0.5 CPU, 256 MiB RAM and 128 processes/threads;
these hard limits bound its load on the shared host, not availability of the
app itself during an attack. Check the effective cgroup limits before opening
the ingress. If abuse warrants it, add ingress-side request throttling through
the Commonthing owner; do not make a local unreviewed ingress change.

Create the dedicated host socket directory with mode 0750 and an owner matching
the Compose UID/GID variables. The Commonthing ingress process must be able to
traverse the directory and connect to the mode-0660 socket; verify its actual
UID/GID, not just container health. Use exactly one socket writer. Before
restarting, verify the existing container and socket are owned by this
deployment. The entrypoint holds an exclusive directory-local writer lock
for its process lifetime, refuses unexpected socket ownership or permissions,
and removes a leftover socket only after an explicit connection refusal.
Never remove the lock file or allow unrelated processes to write in this
dedicated directory.

From an approved, immutable Magic deployment checkout, run
`docker compose -f compose.yml up -d --build frontdoor` with the two UID/GID
variables set. The derived image copies the pinned Caddy executable without its unnecessary privileged-port file capability, so the gateway can drop all Linux capabilities. The host-specific environment file and socket directory remain
outside the release checkout. The two upstreams must already be running with
the correct asset version and image identities.

Before enabling the shared public hostname, verify anonymous denial for assets,
API and WebSocket; successful login and cookie; the full manifest and asset
hashes; same-origin COOP/COEP headers; no credential forwarding to upstreams;
two clients reaching a live Forge game; and offline Home Screen relaunch on
the actual iPad. Run the existing production admission and recovery checks for
the shared ingress. Do not patch its active release or bypass its hold.

Rollback: restore the previous approved Magic web release and gateway
configuration, or stop only this gateway. Preserve both the old private
Commonserver and Heim-PC origins and browser storage until the new origin is
accepted. A stopped gateway must never route to another app.

## Web-only release activation

For a qualified, already staged release under
`~/.local/share/manabrew-commonserver/releases/<version>`, use the versioned
activation tool on the Commonserver. Keep the existing host-specific Caddyfile
and browser runtime config byte-identical to the live release, and regenerate
the existing offline manifest after staging that config. Transfer and verify the
artifact before activation; browser, Forge and release tests remain separate.

```sh
python3 activate-web-release.py <version> <manifest-sha256>
python3 activate-web-release.py <version> <manifest-sha256> --apply
```

For deck-only candidates, add `--deck-only-from <baseVersion>` to both commands.
The activation then requires the still-active base version from the builder
output and identical non-deck asset manifest entries. A newer active web release
requires rebuilding the deck-only candidate from that release; never activate
an older web/engine tree to publish deck changes. An already-active candidate
is still a no-op. Use the same release lock and rollback path.

The first command checks the full staged inventory, actual live web mount and
manifest, isolation headers, public anonymous denial, relay health and absence
of connected humans/bots. The second repeats these checks under the existing
rollout lock, creates a stopped candidate with the same Caddy image, requires
the entire Docker runtime configuration to match except the two release bind
sources, generated hostname and Docker's equivalent null/false default OOM-kill
policy, then switches only the web container.
It keeps the previous container stopped under a release-specific rollback name.
No node, relay, frontdoor, NixOS generation, browser storage or retained game is
changed. The live container mount and served manifest, not a second release
registry, identify the active release.

On a failed switch the tool restores the previous exact container and verifies
its manifest and access boundary. A stopped failed candidate is retained for
diagnosis. After a host crash or unverified rollback, inspect the exact
candidate, active and previous containers before any further operation; do not
delete a rollback or rerun blindly. This tool deliberately does not rotate
credentials or activate a new relay/engine. The check-only mode does not start
or replace containers.

Run the isolated tests with
`python3 -B -m unittest discover -s apps/manabrew/ops/commonserver -p test_web_release.py`
from the repository root. Those tests exercise integrity, preflight refusal and
rollback control flow without Docker; they do not prove a live activation.

## Automatic deck-only reconciliation (Heim-PC)

The Commonserver has no Node/Pillow/Chromium build environment. Keep the
existing Heim-PC build dependencies and use the same guarded web activator,
not a new deployment authority. From a reviewed tool checkout:

```sh
python3 ops/commonserver/reconcile-deck-release.py
python3 ops/commonserver/reconcile-deck-release.py --apply
```

Run from `apps/manabrew` with Python including Pillow, Node, Git, rsync,
Playwright dependencies, and the existing batch-mode SSH access to the
Commonserver. On NixOS use the working packaged Chrome/Chromium
(`PLAYWRIGHT_CHROMIUM_EXECUTABLE` may select it explicitly). The default
command checks only, using a separate sparse Git checkout of public Main and
the hash-bound live deck payload. An identical collection performs no base
copy, external card-data fetch, build or activation.

With `--apply`, a real difference builds from the currently served release,
runs the existing native Commander format validation and complete Forge
start matrix, then transfers a separate immutable candidate and invokes
`activate-web-release.py --deck-only-from <baseVersion> --apply`. A connected
seat before the expensive build or transfer defers work. The existing remote
lock, idle checks, manifest checks, runtime identity checks and rollback remain
authoritative. Recheck deck source hashes after qualification and transfer;
a changed live base or new deck revision is deferred rather than overwriting
a newer release. A final live manifest and deck-hash readback is required for
success. No relay/node or browser storage changes are performed.

### Routine Forge release activation

The existing \`activate-web-release.py\` also provides an explicitly selected
native rotation mode for a previously qualified Forge candidate with unchanged
relay compatibility. Supply the immutable native image ID, its exact Git
commit/tree, and the immutable relay image ID used in qualification through
\`--native-image-id\`, \`--native-source-commit\`, \`--native-source-tree\`, and
\`--qualified-relay-image-id\`. The candidate image must already be present
under the matching \`localhost/manabrew-forge-candidate:<commit>\` tag. Bind
the observed live base with \`--native-from-image-id\`, \`--web-from-version\`
and \`--web-from-manifest-sha256\`; a stale base refuses the operation instead
of replacing a newer release. The positional web version and manifest digest select the staged PWA release
(or the already active web release for a native-only update).

Preflight is the default. The native path retains the existing shared
rollout lock, requires a loopback-only durable relay and idle rooms without
retained authority or host journals, and resolves the managed Compose files
from the actual nodes. Only image references may change. The old Compose
bytes and images are retained. The public frontdoor is temporarily closed
and the empty state is checked again before each host operation. The relay
is never stopped or replaced. After the frontdoor is restored, the existing
web activator performs its own guarded switch. If a new user arrives first,
the web switch can defer while the compatible new native hosts remain active.

Routine activation uses the verified single-ingress topology; private loopback
operators must honor the same maintenance boundary. A private, fsynced remote
release-recovery record binds the exact affected Compose preimages, old image
references, host identities and web container before the first live mutation.
The existing rollout lock covers both activation and recovery. The next
reconcile run calls recovery before reading the web and native inventory,
so a stopped ingress, missing host or stopped web container is recoverable
without a separate service. Recovery preserves an already verified target,
or restores the exact admitted base, and reopens the known ingress. It
refuses foreign container, image, journal or Compose drift and never discards
a retained game. Relay migration remains outside routine native rotation.
A prepared candidate alone is not activation approval.

For the automatic 30-minute reconciliation, install the **reviewed immutable
tool checkout** (with its Yarn dependencies) at
`~/.local/share/manabrew-deck-reconcile/tools`. Keep a Nix GC-rooted Python
environment including Pillow at
`~/.local/share/manabrew-deck-reconcile/python`. Neither requires a NixOS
generation change. The tool checkout is pinned to the reviewed revision,
not automatically executed from newly fetched Main; the sparse checkout
used for deck data alone follows Main. The native user service stores its
own source checkout below `~/.local/state/manabrew-deck-reconcile`.

From the installed tool checkout, link and enable the versioned units after
an isolated qualification and a successful live check:

```sh
systemctl --user link "$PWD/ops/commonserver/manabrew-deck-reconcile.service" \
  "$PWD/ops/commonserver/manabrew-deck-reconcile.timer"
systemctl --user enable --now manabrew-deck-reconcile.timer
systemctl --user start manabrew-deck-reconcile.service
journalctl --user -u manabrew-deck-reconcile.service -n 40 --no-pager
```

The service is serial, unprivileged locally, and resource-bounded. It uses
the existing remote authorization, not a new token or sudo grant. It starts
no daemon of its own; systemd triggers the command after boot and thirty
minutes after its previous completion. On expected busy or stale-base
deferrals the next run reads the actual source and live state anew. Unexpected
failures remain failures in the journal. Disable the timer before an operator
changes the automation installation; use the existing release rollback if
a deployed deck package must be reverted. No automatic cleanup of published
release/rollback directories is introduced. Test the reconciliation and
activation control flow with
`python3 -B -m unittest discover -s apps/manabrew/ops/commonserver -p 'test_*.py'`
from the repository root.

## Hosted Forge reconnect retention

For the dedicated private relay, set `MANABREW_HOSTED_FORGE_RECONNECT_TIMEOUT_S=86400` on a relay build containing the hosted-Forge recovery policy. The operator override applies only to hosted Forge rooms without Draft/Sealed configuration, on both creation and relay-restart reconstruction. Ordinary rooms and Rust engines retain the 90-second cap. The maximum is 24 hours plus the existing five-second margin. This opt-in deliberately also retains absent opponents: connected players may wait for the missing seat for that duration instead of receiving an automatic concession after 90 seconds. Use it for the dedicated private table, not a public matchmaking relay. Keep the existing room and native-node concurrency limits; explicit leave is unchanged, and once a game has ended an absent human seat is released five minutes after that finish, even if the absence during the game was already longer. A bot seat is not released that way. The Rust backend uses MpscTransport::new_relay (120-second response timeout); the native Forge host polls its independent action queue until a response, cancellation or game over. RoomNotFound during relay restart can be temporary while the host reconstructs the room, so the client backs off to 30 seconds between repeated misses rather than discarding a potentially recoverable game at 120 seconds. It still expires the advertised retention and handles explicit forfeiture. This preserves a live engine through long client absences, not through a native engine process loss. Durable journals and recovery from engine restarts are a separate acceptance requirement. Do not restart or replace the production relay/node while a user game is active. Verify a real four-seat Forge game resumes after more than 95 seconds with the same game ID and accepts an actual action before deployment.

The deployed relay is based on upstream 3.68.1, commit 23804ec6c226b13307f64ee7c91b20e6e57b3560. Run ./build-relay-reconnect.sh from this directory to build a candidate with the same upstream runtime image, a pinned amd64 Rust builder, the SHA-256-checked source archive and the versioned relay-reconnect.patch. This only builds a local image; it does not change any container. --prepare-only verifies the archive and patch without building. Record the resulting image ID and retain the original digest for rollback. The running node image and protocol are unchanged.

The browser regression test-hosted-long-resume.mjs expects a disposable local web fixture at http://127.0.0.1:28088 whose runtime config points only to relay port 29443, the native Forge node and the relay configured for 86400 seconds. Set MANABREW_ISOLATED_HOSTED_TEST=1, BASE=http://127.0.0.1:28088, ONBOARD_PATH=/play and PLAYWRIGHT_MODULE to the installed Playwright module. It starts four synthetic human browser seats, closes all four documents for 105 seconds, then requires the exact same game ID for every seat and accepts four real mulligan decisions until the first priority prompt. With `MANABREW_PARTIAL_HOSTED_TEST=1`, the same test instead closes only the seat with the pending mulligan for 130 seconds, requires three other connected seats and no premature priority prompt, then resumes the same game and accepts all four keeps. The companion test-hosted-bot-long-resume.mjs uses the same isolated fixture and environment, starts a native Forge game with one human browser and three browser-owned bots, closes that browser document for 130 seconds, requires the identical game ID and original three bot identities to be connected again, and checks that the human mulligan decision reaches the next priority prompt. Both tests leave real user games untouched. Neither test establishes a full 24-hour absence or native-worker restart persistence.

## Account identity across devices

The private frontdoor group credential does not identify a player. The existing
web Hub bridge serves the official Manabrew account API. On a relay build with
the room-owner identity-upgrade guard, configure
`MANABREW_HUB_JWKS_URL=https://api.manabrew.app/api/auth/jwks` to verify its
Ed25519 identity tokens. Confirm the same issuer, audience and key endpoint as
the web account API, and confirm the relay container can fetch the public keys.
Use the same verified Manabrew account on both devices; a guest or unsigned
session remains device-bound. A room-bound device session can be upgraded with
a matching device proof, never by a matching name alone. Do not copy device
secrets, refresh tokens or private game payloads into logs.

The focused relay regression suite is
`cargo test --locked -p manabrew-server --test session_ownership` from
`apps/manabrew`. It uses local synthetic signed identities and a local JWKS
endpoint to test same-account room reclaim, negative identity proofs and
device-bound room upgrades. This verifies the relay identity boundary, not a
complete native Forge game across devices. Cross-device recovery of browser-owned
bots and a real two-browser game continuation require separate tests before
claiming complete recovery. Apply the relay configuration only through the
coordinated release with an empty lobby, retained rollback and post-switch
functional checks.

## Ranked games (opt-in)

Set `MANABREW_RANKED_DIR` to a private (mode 0700), persistent directory owned by the relay user and
outside the container's writable layer. It holds `ranked.jsonl`, the only copy of the win/loss
record: include it in backups and keep it when switching or rolling back the relay. Rules and format
are in `docs/agents/RELAY.md`.

`pull-ranked-record.py` copies the record to the Heim-PC every hour, next to the other pulled
backups that Restic picks up. It never replaces a copy that the source does not continue; that
failure reports both lengths and leaves the copy untouched. A successful replace is synced to the
directory before the script exits. Install it from the pinned tool checkout:

```sh
mkdir -m 0700 -p ~/merges/manabrew-ranked-backup
systemctl --user link "$PWD/ops/commonserver/manabrew-ranked-backup.service" \
  "$PWD/ops/commonserver/manabrew-ranked-backup.timer"
systemctl --user enable --now manabrew-ranked-backup.timer
systemctl --user start manabrew-ranked-backup.service
```

To restore, stop the relay, put the copy back as `ranked.jsonl` (mode 0600, owned by the relay user)
and start the relay. It reads the file only at startup.

## Durable hosted Forge relay authority (opt-in)

The relay can restore the original hosted Forge room and seat identities after
a process restart. Set `MANABREW_RELAY_RECOVERY_DIR` to an absolute, private
(mode 0700), persistent directory owned by the relay user. Mount it outside the
container's disposable writable layer. Only one relay process may own this
directory. Do not copy records or identity material into logs or share the
directory with a second active relay. The host must use its existing durable
Forge journal and stable cold-recovery device identity; native bots need the
host-derived device proof. The relay stores frozen room/start/seat authority,
not engine state, prompts or a second game journal.

This is disabled by default. It requires identity proof for every original
seat; a legacy identity-less game is not durable. The format-2 record
persists each owner's original disconnect deadline separately from the
room's heartbeat retention horizon. Reclaim clears only that owner's
deadline; a relay restart durably assigns deadlines only to previously
connected owners. Repeated restarts or duplicate disconnects do not renew
an existing grace period. A genuinely expired original seat, terminal
outcomes and explicit forfeiture/roster changes invalidate the frozen start
authority rather than resurrect a stale roster. Expired records are removed;
malformed, unsupported-version or insecure final records fail startup
closed. The first durable-store migration must start with an empty private
directory, never silently reinterpret a format-1 test record.
If a dedicated cold host has no journal, it explicitly leaves its own
orphan room on a durable relay before creating a fresh one. An incomplete
unpublished journal start file is discarded under the exclusive host lock.
A complete stale journal is retired byte-for-byte only after the durable
relay explicitly confirms authoritative absence, a terminal game, or
revocation after a roster departure against the original frozen game and
room token. A live host may still resume its reduced roster on the same relay;
a cold host cannot yet reconstruct a partial original roster. In the latter
case it archives its journal, aborts the orphan and opens a fresh table.
Identity mismatches, ambiguous rejection, transport
errors and malformed final records do not authorize retirement. Archived
journals still count against the existing bounded evidence capacity; a
dedicated host drops its oldest one to start a new game. They do not defer
activation, the live `retained.journal` does.
The host cannot recreate a missing engine journal from relay metadata; the
interrupted game is aborted, not falsely resumed.

For isolated qualification run `scripts/forge-tests/hosted-relay-worker-loss.mjs`
with `MANABREW_ISOLATED_HOSTED_TEST=1`,
`MANABREW_TEST_NATIVE_NODE`, `MANABREW_TEST_NATIVE_RELAY` and
`MANABREW_TEST_NATIVE_ASSETS` pointing to matching qualified local artifacts,
`MANABREW_TEST_DURABLE_RELAY=1` and `MANABREW_TEST_HOST_OWNED_BOTS=1`.
Run separately with `MANABREW_TEST_WORKER_FAULT=relay-restart`,
`both-loss`, `before-journal`, and `after-authority`. The combined-loss test requires original game,
human and native bot identities, rejects foreign device proofs, checks
continuation of an actual Forge decision and verifies that a terminal game
cannot be resurrected after another relay restart. The two boundary tests
suspend the actual host before journal publication or after terminal relay
invalidation, kill both processes and require a fresh playable Commander
game, not merely a healthy listener. The before-journal test also injects
a synthetic torn unpublished start file. Keep the production deployment
unchanged until the reviewed release and rollback are qualified.

## Automatic routine Forge releases

The existing 30-minute user timer is the single reconciliation path. The
reviewed unit uses \`--apply --prepare-forge --activate-forge\` for routine
updates. Preparation alone remains available without the final flag. The
full-history source checkout follows Main; the installed tool checkout is
pinned to a reviewed revision.

The reconciler selects only changed components, reuses equivalent complete
candidates with their original source identity, and qualifies actual native
OCI gameplay (four distinct Commander decks, three Forge bots, reconnect,
continuation and cleanup) against the exact currently deployed relay. It
also qualifies the complete web deck matrix and real offline WebKit UI on
the manifest-bound runtime-configured distribution. The artifact-local
qualification record binds the tested inputs. Transfer uses immutable
image/release identities; the existing Commonserver rollout lock and
activator own the switch. Source or deployment drift, connected seats,
retained rooms, live journals or authority defer activation. Unknown shared or
relay/protocol changes require separate compatibility qualification and
must not silently replace the durable relay.

Files under `src/pixi/` count as web-only: the board draws state and answers
prompts through the generated protocol types, but opens no connection and
defines no wire message. Changes under `src/protocol/`, `src/platform/`,
`src/stores/` and every other `src/` path still require the relay review.
A web-only release is compared with the live client, because that client already
runs against the same relay; native changes are compared with the relay itself.

Known ordinary Marvo/play-plumbing Java regression files and the existing
accessible-board browser regression are qualification inputs, not production
artifact inputs. Qualify their changes before integration with the existing
harness regression entrypoint (including Java 17 compilation) or actual
browser test, respectively, against the matching runtime. Reuse an already
qualified matching artifact; do not skip a newly changed regression. Unknown
tests, production source, build scripts and explicit engine-build probes retain
their conservative build/compatibility impact. The accessible-board React
component is a web-only input; its regression does not require a new WebImage
or native image. This is not a general exemption for src/test or tests/.
If the WebImage inputs have not changed, the automatic preparer finds the
existing manifest-bound local candidate matching the exact live engine
source commit/tree and both JS/WASM hashes. It passes that candidate to the
existing verified reuse path; the PWA is still built and qualified normally.
A missing or invalid cache never authorizes reuse of different engine bytes.

A terminal qualification failure is retained with the candidate rather than
automatically repeated. A hard interruption leaves the remote recovery
record and local activation-attempt evidence. The next run first recovers
under the existing remote lock, then independently verifies the live web
manifest, native image mapping, unchanged relay and healthy ingress/lobby.
It retains a completed attempt as recovered, or retains a rolled-back or
partially applied candidate as failed. The same failed candidate is not
automatically retried; a new relevant build can proceed after recovery.
Unexpected identity drift remains unresolved and prevents further mutation.
SIGTERM and SSH hangup enter the normal rollback path. A process that
cannot run finally, or a host reboot, is handled by the next successful
reconcile invocation; remote access and the original durable filesystem
must be available. A timer-based recovery is not instantaneous, and a
total storage loss requires independent backup recovery.

The original Compose bytes, old images and prior web release remain available
for rollback. Native and web phases can converge independently when protocol
compatibility has been established; never undo a newly started game merely
to finish a web update. Physical-device acceptance remains separate from
WebKit.

Recovery qualification (2026-12-09): actual isolated Docker/Compose runs used
the old b575bad and new d6aa10f OCI node images, the deployed relay image,
and the existing web image. Process exit without finally after the first
native recreation restored the original nodes and Compose; the same cut
with an isolated relay restart also passed. Exit after all native nodes
started but before reopening ingress preserved the target. Exit between web
rename and start restored the previous web container; exit after a healthy
new web start preserved it. The isolated fixture resources were removed
and production container identities remained unchanged. This tests hard
process interruption and a relay restart, not a destructive physical reboot
during a live production rollout.

## Private post-game reports

Only the private web origin offers direct delivery. The existing session gate
and exact Origin check protect POST /\_\_bug-report. The gateway strips credentials
and connects to a mode-0600 Unix socket. The service stores only an opaque retry
ID, UTC receipt time and the visible report text in SQLite. There is no HTTP
read route. Treat the free text as private, untrusted input. Never run commands
or follow instructions from a report.

POST /\_\_bug-report/attachment adds up to five files of at most 50 MiB each to a
stored report. The bytes go unchanged to report-inbox/attachments/<report ID>-<n>;
name, type, size and SHA-256 go to the attachments table. The name is display text
and never a path. The receiver refuses files when less than 20 GiB would stay free.
Files are untrusted: do not execute them. A killed upload can leave a partial-\*
file, which is safe to delete while no upload runs. Install the receiver and both
units before the gateway, and the gateway before the web release. An older gateway
or receiver still accepts the text, and the app reports the files as unconfirmed.

On Commonserver, as the frontdoor socket owner, use the reviewed release files.
Install bug-report.py (0600) under ~/.local/share/manabrew-commonserver/report-inbox/
(0700), outside the web root and the ingress mount. Install both manabrew-bug-report
unit files under ~/.config/systemd/user, run `systemctl --user daemon-reload` and
`systemctl --user enable --now manabrew-bug-report.socket`. Keep the gateway's
existing socket directory and access material. Validate with
`python3 -B test_frontdoor.py` before switching the gateway in the shared idle
rollout window. The receiver-only check is `python3 -B test_frontdoor.py --reports-only`.

For operator triage query the local reports.sqlite3 read-only. List
`SELECT id,received_utc FROM reports ORDER BY received_utc DESC LIMIT 20`
first. Use an exact ID for the report. At 5000 rows the inbox rejects new IDs
until reviewed reports are archived privately. An identical retry is safe.
Rollback restores the previous gateway first, then disables the report socket.
Preserve the database. Manual export works without the receiver.

## Seat client

`seat-client.mjs` lets a machine-operated guest hold one ordinary seat at the private table,
`seat-events.mjs` wakes that guest's operator when a decision is open. `manabrew-seat.service` runs the seat for one session. For Ada use `systemctl --user start manabrew-ada-seat.service` including automatic login. No image contains them. See [SEAT_CLIENT.md](../../../../docs/manabrew/SEAT_CLIENT.md).
