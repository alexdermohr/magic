#!/usr/bin/env python3
"""Activate a staged Commonserver web release without replacing any game host."""
import argparse
import fcntl
import hashlib
import json
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = Path.home() / ".local/share/manabrew-commonserver"
WEB = "manabrew-commonserver-public-web"
WEB_URL = "http://127.0.0.1:18087"
RELAY_URL = "http://127.0.0.1:19444"
PUBLIC_URL = "https://magic.commonthing.net/lobby"
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def regular(path):
    require(path.is_file() and path.resolve() == path, f"Not a regular release file: {path.name}")
    return path


def verify_dist(dist, version, expected_sha):
    require(re.fullmatch(r"[a-f0-9]{20}", version), "Invalid release version")
    require(re.fullmatch(r"[a-f0-9]{64}", expected_sha), "Invalid manifest SHA-256")
    manifest = regular(dist / "offline-assets.json")
    require(digest(manifest) == expected_sha, "Manifest digest mismatch")
    data = json.loads(manifest.read_text())
    require(data["version"] == version, "Manifest version mismatch")
    require(json.loads(regular(dist / "offline-version.json").read_text())["version"] == version,
            "Offline version mismatch")
    seen = set()
    total = 0
    for entry in data["files"]:
        url = entry["url"]
        require(url.startswith("/") and not url.startswith("//") and
                all(x not in ("", ".", "..") for x in url[1:].split("/")) and
                url not in seen, "Invalid or duplicate asset URL")
        seen.add(url)
        path = regular(dist / url[1:])
        require(path.stat().st_size == entry["bytes"] and digest(path) == entry["sha256"],
                f"Asset digest or size mismatch: {url}")
        total += entry["bytes"]
    require({"/index.html", "/config.js", "/offline-sw.js", "/offline-setup.html",
             "/manifest.webmanifest"} <= seen and
            total == data["totalBytes"], "Incomplete manifest")
    return data


def verify_release(root, version, expected_sha):
    require(re.fullmatch(r"[a-f0-9]{20}", version), "Invalid release version")
    release = root / "releases" / version
    verify_dist(release / "dist", version, expected_sha)
    regular(release / "Caddyfile")
    return release


def docker(*args):
    result = subprocess.run(["sudo", "-n", "docker", *args], capture_output=True,
                            text=True, timeout=60)
    require(result.returncode == 0, f"Docker {args[0]} failed (exit {result.returncode})")
    return result.stdout.strip()


def inspect(name):
    result = json.loads(docker("inspect", name))
    require(len(result) == 1, "Ambiguous container identity")
    return result[0]


def names():
    return set(docker("ps", "-a", "--format", "{{.Names}}").splitlines())


def fetch(url, expected=200):
    try:
        response = HTTP.open(url, timeout=10)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        require(response.status == expected and response.geturl() == url,
                f"Unexpected HTTP response for {url}")
        return response.read(), response.headers


def live_version():
    return json.loads(fetch(WEB_URL + "/offline-version.json")[0])["version"]


def verify_live(version, expected_sha):
    require(live_version() == version, "Live version mismatch")
    manifest = fetch(WEB_URL + "/offline-assets.json")[0]
    require(hashlib.sha256(manifest).hexdigest() == expected_sha, "Live manifest mismatch")
    _, headers = fetch(WEB_URL + "/")
    require(headers.get("Cross-Origin-Opener-Policy") == "same-origin" and
            headers.get("Cross-Origin-Embedder-Policy") == "require-corp",
            "Cross-origin isolation missing")
    for path in ("/spellbook-api/unsupported", "/edhrec-api/unsupported"):
        fetch(WEB_URL + path, 404)
    fetch(PUBLIC_URL, 401)


def relay_health():
    status = json.loads(fetch(RELAY_URL + "/health")[0])
    require(status["status"] == "ok" and status["rooms"] == 4, "Relay not healthy with four rooms")
    return status


def idle():
    metrics = set(fetch(RELAY_URL + "/metrics")[0].decode().splitlines())
    require(all(f'manabrew_relay_connections{{kind="{kind}"}} 0' in metrics
                for kind in ("human", "bot")), "Connected human or bot; no activation")
    require(relay_health()["connected_players"] == 4, "Unexpected relay service count")


def protected_snapshot():
    nodes = sorted(n for n in docker("ps", "--format", "{{.Names}}").splitlines()
                   if n.startswith("manabrew-commonserver-forge-")
                   and "-rollback-" not in n and "-candidate-" not in n)
    require(len(nodes) == 4, "Unexpected Forge node count")
    result = []
    for name in nodes + ["manabrew-commonserver-relay", "manabrew-commonserver-frontdoor"]:
        d = inspect(name)
        require(d["State"]["Running"], f"Protected service not running: {name}")
        result.append((name, d["Id"], d["State"]["StartedAt"]))
    return tuple(result)


def binds(release):
    return [f"{release}/dist:/srv/manabrew:ro",
            f"{release}/Caddyfile:/etc/caddy/Caddyfile:ro"]


def verify_mounts(d, release):
    require(sorted(d["HostConfig"]["Binds"]) == sorted(binds(release)), "Unexpected bind configuration")
    expected = {(str(release / "dist"), "/srv/manabrew"),
                (str(release / "Caddyfile"), "/etc/caddy/Caddyfile")}
    mounts = d["Mounts"]
    require(len(mounts) == 2 and all(m["Type"] == "bind" and not m["RW"] for m in mounts)
            and {(m["Source"], m["Destination"]) for m in mounts} == expected,
            "Unexpected container mounts")


def same_config(old, new):
    # Docker supplies a fresh hostname; only the two release bind sources may change.
    require(old["Image"] == new["Image"], "Web image changed")
    for key, excluded in (("HostConfig", {"Binds"}), ("Config", {"Hostname", "Image"})):
        a = {k: v for k, v in old[key].items() if k not in excluded}
        b = {k: v for k, v in new[key].items() if k not in excluded}
        if key == "HostConfig":
            # Docker reports the default OOM-kill policy as null or false.
            # Do not accept a disabled OOM killer or normalize any other field.
            require(all(d.get("OomKillDisable") is None or d.get("OomKillDisable") is False
                        for d in (a, b)), "Unexpected OOM-kill policy")
            a["OomKillDisable"] = b["OomKillDisable"] = False
        require(a == b, f"Unexpected {key} change")


def wait_live(version, expected_sha):
    deadline = time.monotonic() + 30
    while True:
        try:
            verify_live(version, expected_sha)
            return
        except (OSError, RuntimeError, ValueError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


def static_assets(release):
    data = json.loads(regular(release / "dist/offline-assets.json").read_text())
    entries = {entry["url"]: entry for entry in data["files"]}
    require("/personal-decks.json" in entries, "Deck-only release missing deck payload")
    return {url: entry for url, entry in entries.items()
            if url != "/personal-decks.json" and not url.startswith("/a/")}


def activate(root, version, expected_sha, apply=False, deck_only_from=None):
    if deck_only_from is not None:
        require(re.fullmatch(r"[a-f0-9]{20}", deck_only_from), "Invalid deck-only base version")
    release = verify_release(root, version, expected_sha)
    current = live_version()
    require(re.fullmatch(r"[a-f0-9]{20}", current), "Invalid live version")
    old_release = root / "releases" / current
    old = inspect(WEB)
    require(old["State"]["Running"], "Web not running")
    verify_mounts(old, old_release)
    old_sha = digest(regular(old_release / "dist/offline-assets.json"))
    verify_live(current, old_sha)
    for path in ("Caddyfile", "dist/config.js"):
        require(regular(old_release / path).read_bytes() == regular(release / path).read_bytes(),
                f"Runtime configuration changed: {path}")
    before = protected_snapshot()
    relay_health()
    if current == version:
        print(f"ALREADY_ACTIVE {version} {expected_sha}")
        return
    if deck_only_from is not None:
        require(current == deck_only_from, "Deck-only base version is no longer active")
        require(static_assets(old_release) == static_assets(release),
                "Deck-only candidate changed a non-deck asset")
    idle()
    candidate = f"{WEB}-candidate-{version}"
    backup = f"{WEB}-rollback-{current}"
    require(not {candidate, backup} & names(), "Candidate or rollback name already exists")
    print(f"WEB_RELEASE_PREFLIGHT_PASS {current} -> {version} {expected_sha}", flush=True)
    if not apply:
        return
    new_id = docker("create", "--name", candidate, "--restart", "unless-stopped",
                    "--network", "bridge", "-p", "127.0.0.1:18087:80",
                    "--workdir", "/srv", "-v", binds(release)[0], "-v", binds(release)[1],
                    "--entrypoint", "caddy", old["Image"], "run", "--config",
                    "/etc/caddy/Caddyfile")
    switched = False
    try:
        new = inspect(new_id)
        verify_mounts(new, release)
        same_config(old, new)
        require(new["State"]["Status"] == "created", "Unexpected candidate state")
        require(inspect(WEB)["Id"] == old["Id"] and protected_snapshot() == before,
                "Container identity changed before activation")
        idle()
        switched = True
        docker("stop", "-t", "10", old["Id"])
        docker("rename", old["Id"], backup)
        docker("rename", new_id, WEB)
        docker("start", new_id)
        wait_live(version, expected_sha)
        require(inspect(WEB)["Id"] == new_id and protected_snapshot() == before,
                "Container identity changed during activation")
        relay_health()
    except BaseException:
        if switched:
            try:
                new = inspect(new_id)
                if new["State"]["Running"]:
                    docker("stop", "-t", "10", new_id)
                if new["Name"] != "/" + candidate:
                    docker("rename", new_id, candidate)
                prior = inspect(old["Id"])
                if prior["Name"] != "/" + WEB:
                    docker("rename", old["Id"], WEB)
                if not prior["State"]["Running"]:
                    docker("start", old["Id"])
                wait_live(current, old_sha)
                require(protected_snapshot() == before, "Protected service identity changed")
                print(f"WEB_ROLLBACK_VERIFIED {current}", file=sys.stderr)
            except Exception:
                print("WEB_ROLLBACK_NOT_VERIFIED: reconcile the two exact containers", file=sys.stderr)
                raise
        else:
            require(inspect(new_id)["Name"] == "/" + candidate, "Unexpected candidate identity")
            docker("rm", new_id)
        raise
    print(f"WEB_ONLY_ROLLOUT_PASS version={version} container={new_id} rollback={backup}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="staged 20-character asset release version")
    parser.add_argument("manifest_sha256", help="SHA-256 of the staged offline-assets.json")
    parser.add_argument("--apply", action="store_true", help="activate; default is read-only preflight")
    parser.add_argument("--deck-only-from", help="require this live base and identical non-deck assets")
    args = parser.parse_args()
    def interrupted(signum, frame):
        raise KeyboardInterrupt("Activation interrupted")

    signal.signal(signal.SIGTERM, interrupted)
    with (ROOT / "relay-reconnect-rollout.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        activate(ROOT, args.version, args.manifest_sha256, args.apply, args.deck_only_from)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit(f"WEB_RELEASE_STOPPED: {error}")
