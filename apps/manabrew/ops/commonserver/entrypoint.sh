#!/bin/sh
set -eu
umask 007
if ! printf '%s' "${MANABREW_ACCESS_HASH:-}" | grep -Eq '^\$2[aby]\$(10|11|12)\$[./A-Za-z0-9]{53}$'; then
    echo 'Manabrew frontdoor: missing or invalid access hash' >&2
    exit 1
fi
if ! printf '%s' "${MANABREW_ACCESS_COOKIE:-}" | grep -Eq '^[0-9a-f]{64}$'; then
    echo 'Manabrew frontdoor: missing or invalid session material' >&2
    exit 1
fi
socket=/run/manabrew-frontdoor/http.sock
lock=/run/manabrew-frontdoor/.writer.lock
if [ -L "$lock" ] || { [ -e "$lock" ] && [ ! -f "$lock" ]; }; then
    echo 'Manabrew frontdoor: unexpected writer lock path' >&2
    exit 1
fi
exec 9>>"$lock"
if ! flock -n 9; then
    echo 'Manabrew frontdoor: socket writer already active' >&2
    exit 1
fi
if [ -e "$socket" ] || [ -L "$socket" ]; then
    if [ ! -S "$socket" ] || [ -L "$socket" ]; then
        echo 'Manabrew frontdoor: refusing to replace unexpected socket path' >&2
        exit 1
    fi
    if [ "$(stat -c '%u:%a' "$socket")" != "$(id -u):660" ]; then
        echo 'Manabrew frontdoor: unexpected socket owner or mode' >&2
        exit 1
    fi
    # Only a positively refused connection is evidence of a stale listener.
    # An empty reply, timeout, permission error or any HTTP status is not.
    if probe=$(LC_ALL=C curl --verbose --unix-socket "$socket" --connect-timeout 1 --max-time 2 --output /dev/null http://localhost/ 2>&1); then
        echo 'Manabrew frontdoor: existing socket listener' >&2
        exit 1
    else
        case "$probe" in
            *"Connection refused"*) ;;
            *) echo 'Manabrew frontdoor: existing socket is not proven stale' >&2; exit 1 ;;
        esac
    fi
    rm -f "$socket"
fi
exec /usr/local/bin/manabrew-caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
