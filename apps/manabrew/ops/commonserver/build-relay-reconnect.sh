#!/usr/bin/env bash
set -euo pipefail

here=$(cd -- "$(dirname -- "$0")" && pwd)
upstream=23804ec6c226b13307f64ee7c91b20e6e57b3560
archive_sha=f9c55c192be107e232e2786806be6199d10b6908d57e38b61c67962b3acb377c
runtime=ghcr.io/witchesofthehill/manabrew-server@sha256:1fa31f58b78b785cb42cde985c6604a51c00f08fd2b71315c120839d20a617bd
builder=docker.io/library/rust@sha256:4727898c104ecd2e22d780925832502faee9fe4e70581b8572af081370b315a0
oci=${OCI_BUILDER:-podman}
tag=${1:-localhost/manabrew-commonserver-relay:3.68.1-reconnect-v1}
case "$oci" in podman|docker) ;; *) echo "Unsupported OCI_BUILDER" >&2; exit 2;; esac
umask 077
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

curl -fL --retry 1 --max-time 120 "https://codeload.github.com/witchesofthehill/manabrew/tar.gz/$upstream" -o "$tmp/source.tar.gz"
printf '%s  %s\n' "$archive_sha" "$tmp/source.tar.gz" | sha256sum --check
mkdir "$tmp/src"
tar -xzf "$tmp/source.tar.gz" --strip-components=1 -C "$tmp/src"
( cd "$tmp/src"; git apply --check -p3 "$here/relay-reconnect.patch"; git apply -p3 "$here/relay-reconnect.patch" )
patch_sha=$(sha256sum "$here/relay-reconnect.patch" | cut -d' ' -f1)
printf 'Source: %s\nPatch SHA256: %s\nBuilder: %s\nRuntime: %s\n' "$upstream" "$patch_sha" "$builder" "$runtime"
if [[ "$tag" == --prepare-only ]]; then exit 0; fi
cat > "$tmp/src/Dockerfile.commonserver-relay" <<DOCKER
FROM $builder AS builder
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY manabrew-rs/ manabrew-rs/
COPY src-tauri/Cargo.toml src-tauri/Cargo.toml
RUN mkdir -p src-tauri/src && echo 'fn main() {}' > src-tauri/src/main.rs && touch src-tauri/src/lib.rs
COPY tree-sitter-forge-card-script/ tree-sitter-forge-card-script/
COPY xtask/ xtask/
RUN cargo build --locked --release -p manabrew-server

FROM $runtime
COPY --from=builder /build/target/release/manabrew-server /usr/local/bin/manabrew-server
LABEL org.opencontainers.image.revision="$upstream" io.magic.reconnect.patch.sha256="$patch_sha"
DOCKER
format=()
# Podman defaults to OCI, which drops the inherited Docker HEALTHCHECK.
if [[ "$oci" == podman ]]; then format=(--format docker); fi
"$oci" build ${format[@]+"${format[@]}"} --platform linux/amd64 --tag "$tag" --file "$tmp/src/Dockerfile.commonserver-relay" "$tmp/src"
"$oci" image inspect "$tag" --format '{{.Id}}'
