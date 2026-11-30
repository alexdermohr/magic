FROM ghcr.io/witchesofthehill/manabrew-web@sha256:3ea9cd286144c6163028dc5f77637099ae85e9c167d1dee630c87cef461e6d72
USER root
RUN cp /usr/bin/caddy /usr/local/bin/manabrew-caddy \
    && chmod 0755 /usr/local/bin/manabrew-caddy \
    && test -z "$(getcap /usr/local/bin/manabrew-caddy)"
USER 1001:1001
