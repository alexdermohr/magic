#!/bin/sh
set -eu
umask 007
if ! printf '%s' "${MANABREW_ACCESS_HASH:-}" | grep -Eq '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'; then
    echo 'Manabrew frontdoor: missing or invalid access hash' >&2
    exit 1
fi
if ! printf '%s' "${MANABREW_ACCESS_COOKIE:-}" | grep -Eq '^[0-9a-f]{64}$'; then
    echo 'Manabrew frontdoor: missing or invalid session material' >&2
    exit 1
fi
socket=/run/manabrew-frontdoor/http.sock
if [ -e "$socket" ] || [ -L "$socket" ]; then
    if [ ! -S "$socket" ] || [ -L "$socket" ]; then
        echo 'Manabrew frontdoor: refusing to replace unexpected socket path' >&2
        exit 1
    fi
    rm -f "$socket"
fi
exec /usr/local/bin/manabrew-caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
