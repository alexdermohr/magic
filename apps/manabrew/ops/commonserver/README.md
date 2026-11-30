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
Users with a complete offline cache can still play offline after the browser
cookie expires; online access can be renewed through the direct login URL.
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
