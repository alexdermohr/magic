#!/usr/bin/env python3
"""Activate a staged Commonserver web release without replacing any game host."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path.home() / ".local/share/manabrew-commonserver"
WEB = "manabrew-commonserver-public-web"
WEB_URL = "http://127.0.0.1:18087"
WEB_BIND = "127.0.0.1:18087:80"
RELAY_URL = "http://127.0.0.1:19444"
RELAY_BINDINGS = {
    "9443/tcp": [{"HostIp": "127.0.0.1", "HostPort": "19443"}],
    "9444/tcp": [{"HostIp": "127.0.0.1", "HostPort": "19444"}],
}
RELAY_AUTHORITY_VOLUME = "manabrew-commonserver-relay-authority"
FORGE_NODE_PREFIX = "manabrew-commonserver-forge-"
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
                   if n.startswith(FORGE_NODE_PREFIX)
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


RECOVERY_NAME = "release-recovery.json"


def begin_recovery(root, record):
    path = root / RECOVERY_NAME
    require(not path.exists() and not path.is_symlink(),
            "Unresolved release recovery; no activation")
    write_file(path, json.dumps({"schema": 1, **record}, sort_keys=True).encode(), 0o600)


def read_recovery(root):
    path = root / RECOVERY_NAME
    if not path.exists() and not path.is_symlink():
        return None
    require(regular(path).stat().st_uid == os.getuid() and
            stat.S_IMODE(path.stat().st_mode) == 0o600 and path.stat().st_size <= 262144,
            "Invalid private release recovery record")
    record = json.loads(path.read_bytes())
    require(record.get("schema") == 1 and record.get("kind") in ("native", "web"),
            "Unsupported release recovery record")
    return record


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def end_recovery(root):
    (root / RECOVERY_NAME).unlink()
    sync_directory(root)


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
    begin_recovery(root, {"kind": "web", "oldId": old["Id"], "oldVersion": current,
                          "oldManifest": old_sha, "targetVersion": version,
                          "targetManifest": expected_sha, "image": old["Image"]})
    new_id = docker("create", "--name", candidate, "--restart", "unless-stopped",
                    "--network", "bridge", "-p", WEB_BIND,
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
                end_recovery(root)
            except Exception:
                print("WEB_ROLLBACK_NOT_VERIFIED: reconcile the two exact containers", file=sys.stderr)
                raise
        else:
            require(inspect(new_id)["Name"] == "/" + candidate, "Unexpected candidate identity")
            docker("rm", new_id)
            end_recovery(root)
        raise
    end_recovery(root)
    print(f"WEB_ONLY_ROLLOUT_PASS version={version} container={new_id} rollback={backup}")


FORGE_NODES = tuple(FORGE_NODE_PREFIX + suffix for suffix in
                    ("reserve", "duel", "stack-overflow", "war-of-the-spark"))
RELAY = "manabrew-commonserver-relay"
FRONTDOOR = "manabrew-commonserver-frontdoor"


def immutable_image(value):
    require(isinstance(value, str) and re.fullmatch(r"sha256:[a-f0-9]{64}", value),
            "Invalid immutable image ID")
    return value


def image_inspect(ref):
    rows = json.loads(docker("image", "inspect", ref))
    require(len(rows) == 1, "Ambiguous image identity")
    return rows[0]


def verify_forge_image(iid, commit, tree):
    immutable_image(iid)
    require(re.fullmatch(r"[a-f0-9]{40}", commit) and re.fullmatch(r"[a-f0-9]{40}", tree),
            "Invalid Forge source identity")
    tag = "localhost/manabrew-forge-candidate:" + commit
    image = image_inspect(tag)
    config = image["Config"]
    labels = config.get("Labels") or {}
    require(image["Id"] == iid and labels.get("org.opencontainers.image.revision") == commit
            and labels.get("net.commonthing.magic.source-tree") == tree
            and config.get("Entrypoint") and
            Path(config["Entrypoint"][0]).name == "self-hosted-node"
            and "SELF_HOSTED_NODE_ENGINE_BACKEND=forge" in (config.get("Env") or []),
            "Forge candidate image identity or role mismatch")
    return tag


def empty_games(count=None):
    metrics = set(fetch(RELAY_URL + "/metrics")[0].decode().splitlines())
    require(all(f'manabrew_relay_connections{{kind="{kind}"}} 0' in metrics
                for kind in ("human", "bot")), "Connected human or bot; no activation")
    require(all(f'manabrew_relay_rooms{{status="{status}",hosted="{hosted}"}} 0' in metrics
                for status in ("in_game", "finished") for hosted in ("true", "false")),
            "Retained game or missing room metrics; no activation")
    h = json.loads(fetch(RELAY_URL + "/health")[0])
    require(h["status"] == "ok", "Relay unhealthy")
    if count is not None:
        require(h["rooms"] == h["connected_players"] == count and
                f'manabrew_relay_rooms{{status="lobby",hosted="true"}} {count}' in metrics,
                "Unexpected empty lobby/service count")


def wait_empty(count):
    deadline = time.monotonic() + 75
    while True:
        try:
            empty_games(count)
            return
        except (RuntimeError, OSError, ValueError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


def verify_diagnostics(folder):
    # The node publishes these private, bounded archives by atomic rename.
    # A partial file, unexpected object or unrecognized format still blocks.
    attrs = folder.lstat()
    require(stat.S_ISDIR(attrs.st_mode) and stat.S_IMODE(attrs.st_mode) == 0o700
            and attrs.st_uid == 1000, "Invalid diagnostic directory")
    uuid = r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}"
    for index, archive in enumerate(folder.iterdir()):
        match = re.fullmatch(rf"audit-({uuid})_({uuid})[.]jsonl", archive.name)
        attrs = archive.lstat()
        require(index < 16 and match and stat.S_ISREG(attrs.st_mode)
                and stat.S_IMODE(attrs.st_mode) == 0o600 and attrs.st_uid == 1000
                and attrs.st_nlink == 1 and attrs.st_size <= 1024 * 1024,
                "Unexpected host diagnostic state")
        with archive.open("rb") as stream:
            header = json.loads(stream.readline(4096))
            require(isinstance(header, dict) and header.get("schema") == 1
                    and header.get("archive_complete") is True
                    and (header.get("game_id"), header.get("segment")) == match.groups()
                    and header.get("records") == sum(1 for _ in stream),
                    "Incomplete or mismatched host diagnostic archive")


def host_identity(root, name, running):
    require(name in FORGE_NODES, "Unknown Forge host")
    folder = root / ("recovery-" + name.removeprefix(FORGE_NODE_PREFIX))
    require(folder.is_dir() and folder.resolve() == folder and
            stat.S_IMODE(folder.stat().st_mode) == 0o700 and
            (folder.stat().st_uid, folder.stat().st_gid) == (1000, 1000),
            "Host recovery directory drift")
    identity = regular(folder / "host.identity")
    require(stat.S_IMODE(identity.stat().st_mode) == 0o600 and identity.stat().st_uid == 1000,
            "Host identity permission drift")
    entries = {x.name for x in folder.iterdir()}
    # A host that failed a game retires its journal under a fresh UUID. The live one is retained.journal and still blocks.
    retired = {entry for entry in entries if re.fullmatch(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}[.]journal", entry)}
    for journal in retired:
        attrs = (folder / journal).lstat()
        require(len(retired) <= 4 and stat.S_ISREG(attrs.st_mode) and stat.S_IMODE(attrs.st_mode) == 0o600
                and attrs.st_uid == 1000 and attrs.st_nlink == 1 and attrs.st_size <= 64 * 1024 * 1024,
                "Unexpected retired host journal")
    if "decision-audit-v1" in entries:
        verify_diagnostics(folder / "decision-audit-v1")
    require(entries - retired <= {"host.identity", "decision-audit-v1"},
            "Retained host journal or other state; no activation")
    if running:
        require(len(docker("top", name, "-eo", "pid,comm").splitlines()) == 2,
                "Host still owns an engine worker; no activation")
    return digest(identity)


def verify_relay_boundary(expected):
    immutable_image(expected)
    relay = inspect(RELAY)
    require(relay["State"]["Running"] and relay["Image"] == expected,
            "Qualified relay image is no longer active")
    require(relay["HostConfig"]["NetworkMode"] == "bridge" and
            relay["HostConfig"]["PortBindings"] == RELAY_BINDINGS,
            "Relay must be loopback-only for routine maintenance")
    require("MANABREW_RELAY_RECOVERY_DIR=/var/manabrew/authority/private"
            in relay["Config"]["Env"] and any(
                m["Type"] == "volume" and m["Name"] == RELAY_AUTHORITY_VOLUME
                and m["Destination"] == "/var/manabrew/authority" and m["RW"]
                for m in relay["Mounts"]), "Durable relay authority storage missing")
    return relay["Id"], relay["State"]["StartedAt"]


def empty_authority():
    require(docker("exec", RELAY, "stat", "-c", "%u:%a",
                   "/var/manabrew/authority/private") == "0:700" and
            docker("exec", RELAY, "ls", "-A", "/var/manabrew/authority/private") == "",
            "Retained or invalid relay authority; no activation")


def compose_config(path, project):
    return json.loads(docker("compose", "-f", str(path), "-p", project,
                             "config", "--format", "json"))


def compose_up(path, project, service):
    docker("compose", "-f", str(path), "-p", project,
           "up", "-d", "--no-deps", "--pull", "never", service)


def replace_compose_images(original, refs, target):
    text = original.decode()
    for ref, count in refs.items():
        pattern = r"(?m)^([ \t]*image:[ \t]*)" + re.escape(ref) + r"([ \t]*)(?=\r?$)"
        text, replaced = re.subn(pattern, lambda m: m[1] + target + m[2], text)
        require(replaced == count, "Unexpected Compose image reference count")
    return text.encode()


def native_plan(root, target, tag):
    nodes, files = [], {}
    for name in FORGE_NODES:
        current = inspect(name)
        require(current["State"]["Running"] and not current["State"]["OOMKilled"],
                "Forge host not running normally")
        if current["Image"] == target:
            continue
        labels = current["Config"]["Labels"]
        path = Path(labels["com.docker.compose.project.config_files"])
        require(path.is_absolute() and path.is_relative_to(root) and path.resolve() == path
                and path.is_file(), "Unexpected managed Compose source")
        project, service = (labels["com.docker.compose." + key] for key in ("project", "service"))
        require(re.fullmatch(r"[a-z0-9][a-z0-9_-]*", project) and
                re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", service),
                "Invalid Compose project or service")
        if path not in files:
            files[path] = {"project": project, "original": path.read_bytes(),
                           "mode": stat.S_IMODE(path.stat().st_mode),
                           "config": compose_config(path, project), "refs": {}}
        file = files[path]
        require(file["project"] == project, "Conflicting Compose ownership")
        row = file["config"]["services"][service]
        old_ref = row["image"]
        require(row.get("container_name") == name and row.get("user") == "1000:1000"
                and row.get("read_only") is True and current["Config"]["Image"] == old_ref
                and image_inspect(old_ref)["Id"] == current["Image"],
                "Running node or rollback image differs from Compose")
        identity = host_identity(root, name, True)
        verify_native_runtime(root, name, current, current["Image"], identity)
        nodes.append({"name": name, "old": current, "path": path, "project": project,
                      "service": service, "identity": identity, "old_ref": old_ref})
        file["refs"][old_ref] = file["refs"].get(old_ref, 0) + 1
        row["image"] = tag
    for path, file in files.items():
        file["replacement"] = replace_compose_images(file["original"], file["refs"], tag)
    return nodes, files


def verify_native_runtime(root, name, current, expected_image, identity):
    require(current["State"]["Running"] and current["Image"] == expected_image
            and current["RestartCount"] == 0 and not current["State"]["OOMKilled"],
            "Unexpected native runtime state")
    config, host = current["Config"], current["HostConfig"]
    require(config["User"] == "1000:1000" and host["ReadonlyRootfs"] and
            host["NetworkMode"] == "host" and not host["PortBindings"] and
            "SELF_HOSTED_NODE_FORGE_COLD_RECOVERY=1" in config["Env"] and
            "SELF_HOSTED_NODE_FORGE_RECOVERY_DIR=/recovery" in config["Env"],
            "Native runtime contract changed")
    mounts = current["Mounts"]
    expected = root / ("recovery-" + name.removeprefix(FORGE_NODE_PREFIX))
    require(len(mounts) == 1 and mounts[0]["Type"] == "bind" and mounts[0]["RW"]
            and mounts[0]["Source"] == str(expected) and mounts[0]["Destination"] == "/recovery",
            "Native recovery mount changed")
    require(host_identity(root, name, True) == identity, "Native host identity changed")


NATIVE_CONSTRAINT_KEYS = ("Memory", "MemorySwap", "NanoCpus", "CpuShares", "CpuQuota",
                          "CpuPeriod", "CpusetCpus", "PidsLimit", "RestartPolicy",
                          "ReadonlyRootfs", "SecurityOpt", "CapAdd", "CapDrop", "Privileged",
                          "NetworkMode", "PortBindings", "Devices", "Ulimits", "Tmpfs",
                          "OomKillDisable")


def verify_unchanged_constraints(old, new):
    # Compose's complete parsed configuration is checked before activation.
    # Also verify the actual process/container resource and protection settings.
    keys = tuple(k for k in NATIVE_CONSTRAINT_KEYS if k != "OomKillDisable")
    require(all(old["HostConfig"].get(key) == new["HostConfig"].get(key)
                for key in keys), "Native runtime constraints changed")
    require(all(x["HostConfig"].get("OomKillDisable") in (False, None)
                for x in (old, new)), "Unexpected native OOM-kill policy")


def write_file(path, content, mode):
    # Same-directory replacement, with old bytes retained in a separate backup.
    fd, temp = tempfile.mkstemp(prefix=".forge-compose-", suffix=".yml", dir=path.parent)
    temp = Path(temp)
    try:
        with os.fdopen(fd, "wb") as stream:
            os.fchmod(stream.fileno(), mode)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
        sync_directory(path.parent)
    finally:
        if temp.exists():
            temp.unlink()


def retain_compose_backup(path, content, mode, commit):
    backup = path.with_name(path.name + ".before-forge-" + commit)
    try:
        with backup.open("xb") as stream:
            os.fchmod(stream.fileno(), mode)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
    except FileExistsError:
        require(regular(backup).read_bytes() == content and
                stat.S_IMODE(backup.stat().st_mode) == mode,
                "Existing Compose rollback differs; no activation")
    sync_directory(backup.parent)
    return backup


def prepare_compose_files(files, commit):
    staged = {}
    try:
        for path, file in files.items():
            require(regular(path).read_bytes() == file["original"], "Compose preimage drift")
            retain_compose_backup(path, file["original"], file["mode"], commit)
            fd, temp = tempfile.mkstemp(prefix=".forge-candidate-", suffix=".yml", dir=path.parent)
            temp = Path(temp)
            staged[path] = temp
            with os.fdopen(fd, "wb") as stream:
                os.fchmod(stream.fileno(), file["mode"])
                stream.write(file["replacement"])
                stream.flush()
                os.fsync(stream.fileno())
            require(compose_config(temp, file["project"]) == file["config"],
                    "Compose candidate changes more than selected images")
        return staged
    except BaseException:
        for temp in staged.values():
            temp.unlink(missing_ok=True)
        raise


def native_recovery_record(root, nodes, files, front, relay_before, image_id,
                           commit, tree, relay_image_id):
    return {"kind": "native", "frontdoorId": front["Id"], "relayId": relay_before[0],
            "relayImage": relay_image_id, "targetImage": image_id,
            "commit": commit, "tree": tree,
            "files": [{"path": str(path.relative_to(root)), "mode": f["mode"],
                       "original": hashlib.sha256(f["original"]).hexdigest(),
                       "replacement": hashlib.sha256(f["replacement"]).hexdigest()}
                      for path, f in files.items()],
            "nodes": [{"name": n["name"], "path": str(n["path"].relative_to(root)),
                       "project": n["project"], "service": n["service"],
                       "identity": n["identity"], "oldImage": n["old"]["Image"],
                       "oldRef": n["old_ref"], "constraints":
                       {k: n["old"]["HostConfig"].get(k) for k in NATIVE_CONSTRAINT_KEYS}}
                      for n in nodes]}


def recover_native(root, record):
    """Recover an interrupted, already admitted rotation using its durable preimages."""
    immutable_image(record["targetImage"])
    require(re.fullmatch(r"[a-f0-9]{40}", record["commit"]) and
            re.fullmatch(r"[a-f0-9]{40}", record["tree"]), "Invalid recovery source identity")
    relay = verify_relay_boundary(record["relayImage"])
    require(relay[0] == record["relayId"], "Recovery relay identity changed")
    front = inspect(FRONTDOOR)
    require(front["Id"] == record["frontdoorId"], "Recovery ingress identity changed")
    nodes = record["nodes"]
    require(nodes and len(nodes) == len({n["name"] for n in nodes}) <= len(FORGE_NODES)
            and all(n["name"] in FORGE_NODES for n in nodes), "Invalid recovery node scope")
    files = {}
    for f in record["files"]:
        path = root / f["path"]
        require(path.is_relative_to(root) and path.resolve() == path and path.is_file()
                and f["path"] not in files, "Invalid recovery Compose path")
        backup = regular(path.with_name(path.name + ".before-forge-" + record["commit"]))
        require(digest(backup) == f["original"] and digest(path) in
                (f["original"], f["replacement"]) and
                stat.S_IMODE(backup.stat().st_mode) == f["mode"],
                "Recovery Compose preimage drift")
        files[f["path"]] = (path, backup, f)
    require(set(files) == {n["path"] for n in nodes}, "Recovery Compose scope mismatch")

    def guard(closed=False):
        require(verify_relay_boundary(record["relayImage"]) == relay and
                inspect(FRONTDOOR)["Id"] == front["Id"], "Recovery topology drift")
        if closed:
            require(not inspect(front["Id"])["State"]["Running"],
                    "Recovery ingress must stay closed")
        empty_games()
        empty_authority()

    def node_state(n):
        name = n["name"]
        current = inspect(name) if name in names() else None
        if current is not None:
            labels = current["Config"]["Labels"]
            path = files[n["path"]][0]
            require(current["Image"] in (n["oldImage"], record["targetImage"]) and
                    labels["com.docker.compose.project.config_files"] == str(path) and
                    labels["com.docker.compose.project"] == n["project"] and
                    labels["com.docker.compose.service"] == n["service"],
                    "Recovery node ownership or image drift")
        require(host_identity(root, name, bool(current and current["State"]["Running"]))
                == n["identity"], "Recovery host identity changed")
        return current

    def verify_node(n, current, expected):
        verify_native_runtime(root, n["name"], current, expected, n["identity"])
        verify_unchanged_constraints({"HostConfig": n["constraints"]}, current)

    guard()
    states = [node_state(n) for n in nodes]
    complete_new = all(c and c["State"]["Running"] and c["Image"] == record["targetImage"]
                       for c in states) and all(digest(p) == f["replacement"]
                                               for p, _, f in files.values())
    complete_old = all(c and c["State"]["Running"] and c["Image"] == n["oldImage"]
                       for n, c in zip(nodes, states)) and all(digest(p) == f["original"]
                                                            for p, _, f in files.values())
    if not complete_new:
        for n in nodes:
            immutable_image(n["oldImage"])
            require(image_inspect(n["oldRef"])["Id"] == n["oldImage"],
                    "Recovery rollback image drift")
    if not complete_new and not complete_old:
        try:
            if front["State"]["Running"]:
                guard()
                docker("stop", "-t", "10", front["Id"])
            guard(True)
            for path, backup, f in files.values():
                guard(True)
                require(digest(path) in (f["original"], f["replacement"]),
                        "Recovery Compose changed during rollback")
                if digest(path) != f["original"]:
                    write_file(path, backup.read_bytes(), f["mode"])
            for n in nodes:
                guard(True)
                current = node_state(n)
                if not current or not current["State"]["Running"] or current["Image"] != n["oldImage"]:
                    path = files[n["path"]][0]
                    require(image_inspect(n["oldRef"])["Id"] == n["oldImage"],
                            "Recovery rollback image changed")
                    row = compose_config(path, n["project"])["services"][n["service"]]
                    require(row.get("container_name") == n["name"] and
                            row["image"] == n["oldRef"], "Recovery Compose service drift")
                    compose_up(path, n["project"], n["service"])
                verify_node(n, inspect(n["name"]), n["oldImage"])
            wait_empty(4)
        finally:
            # Even a failed recovery must try to restore the known ingress;
            # keep the journal if any check or rollback failed.
            require(inspect(FRONTDOOR)["Id"] == front["Id"], "Recovery ingress changed")
            if not inspect(front["Id"])["State"]["Running"]:
                docker("start", front["Id"])
    else:
        if complete_new:
            verify_forge_image(record["targetImage"], record["commit"], record["tree"])
        for n, current in zip(nodes, states):
            verify_node(n, current, record["targetImage"] if complete_new else n["oldImage"])
        wait_empty(4)
        if not inspect(front["Id"])["State"]["Running"]:
            docker("start", front["Id"])
    require(inspect(front["Id"])["State"]["Running"], "Recovery ingress restoration failed")
    require(verify_relay_boundary(record["relayImage"]) == relay, "Recovery relay changed")
    relay_health()
    fetch(PUBLIC_URL, 401)
    end_recovery(root)
    return "completed-native" if complete_new else "rolled-back-native"


def recover_web(root, record):
    old_version, target_version = record["oldVersion"], record["targetVersion"]
    old_release = verify_release(root, old_version, record["oldManifest"])
    require(re.fullmatch(r"[a-f0-9]{20}", target_version), "Invalid recovery web version")
    target_release = root / "releases" / target_version
    old = inspect(record["oldId"])
    candidate = f"{WEB}-candidate-{target_version}"
    backup = f"{WEB}-rollback-{old_version}"
    require(old["Image"] == record["image"] and old["Name"] in ("/" + WEB, "/" + backup),
            "Recovery previous web identity changed")
    verify_mounts(old, old_release)
    present = names()
    new = None
    if WEB in present and inspect(WEB)["Id"] != old["Id"]:
        require(candidate not in present, "Ambiguous web recovery candidate")
        new = inspect(WEB)
    elif candidate in present:
        new = inspect(candidate)
    if new:
        verify_mounts(new, target_release)
        same_config(old, new)
        if new["Name"] == "/" + WEB and new["State"]["Running"]:
            try:
                verify_release(root, target_version, record["targetManifest"])
                verify_live(target_version, record["targetManifest"])
                relay_health()
            except (OSError, RuntimeError, ValueError):
                pass
            else:
                require(not old["State"]["Running"] and old["Name"] == "/" + backup,
                        "Previous web rollback identity changed")
                end_recovery(root)
                return "completed-web"
        if new["State"]["Running"]:
            docker("stop", "-t", "10", new["Id"])
        if new["Name"] == "/" + WEB:
            docker("rename", new["Id"], candidate)
    if old["Name"] != "/" + WEB:
        require(WEB not in names(), "Web name occupied during recovery")
        docker("rename", old["Id"], WEB)
    if not inspect(old["Id"])["State"]["Running"]:
        docker("start", old["Id"])
    wait_live(old_version, record["oldManifest"])
    relay_health()
    end_recovery(root)
    return "rolled-back-web"


def recover_release(root):
    record = read_recovery(root)
    if record is None:
        return "none"
    if record["kind"] == "web":
        return recover_web(root, record)
    try:
        return recover_native(root, record)
    finally:
        front = inspect(FRONTDOOR)
        require(front["Id"] == record["frontdoorId"], "Recovery ingress identity changed")
        if not front["State"]["Running"]:
            docker("start", front["Id"])


def rotate_native(root, image_id, commit, tree, relay_image_id, base_image_id, apply=False):
    # Called inside the same rollout lock as the web activator. Never change relay.
    root = root.resolve(strict=True)
    tag = verify_forge_image(image_id, commit, tree)
    immutable_image(base_image_id)
    relay_before = verify_relay_boundary(relay_image_id)
    front = inspect(FRONTDOOR)
    require(front["State"]["Running"] and front["HostConfig"]["NetworkMode"] == "host",
            "Expected public ingress is not running")
    current_nodes = [inspect(name) for name in FORGE_NODES]
    require(all(node["State"]["Running"] and not node["State"]["OOMKilled"]
                for node in current_nodes), "Forge host not running normally")
    require(all(node["Image"] in (base_image_id, image_id) for node in current_nodes),
            "Native base image changed; no activation")
    if all(node["Image"] == image_id for node in current_nodes):
        print("NATIVE_FORGE_ALREADY_ACTIVE", image_id, flush=True)
        return
    empty_games(4)
    empty_authority()
    nodes, files = native_plan(root, image_id, tag)
    require(nodes and all(node["old"]["Image"] == base_image_id for node in nodes),
            "Native runtime changed during preparation")
    print("NATIVE_FORGE_PREFLIGHT_PASS", commit, len(nodes), flush=True)
    if not apply:
        return
    staged = prepare_compose_files(files, commit)
    begin_recovery(root, native_recovery_record(root, nodes, files, front, relay_before,
                                               image_id, commit, tree, relay_image_id))
    ingress_closed, touched, swapped, settled = False, [], [], False

    def maintenance_guard(count=None):
        require(inspect(FRONTDOOR)["Id"] == front["Id"] and
                not inspect(front["Id"])["State"]["Running"],
                "Public ingress is no longer closed")
        require(verify_relay_boundary(relay_image_id) == relay_before,
                "Relay changed during native activation")
        empty_games(count)
        empty_authority()

    try:
        require(inspect(FRONTDOOR)["Id"] == front["Id"] and
                verify_relay_boundary(relay_image_id) == relay_before,
                "Ingress or relay changed before activation")
        empty_games(4)
        empty_authority()
        ingress_closed = True
        docker("stop", "-t", "10", front["Id"])
        maintenance_guard(4)
        for node in nodes:
            name, old = node["name"], node["old"]
            maintenance_guard()
            require(inspect(name)["Id"] == old["Id"] and
                    host_identity(root, name, True) == node["identity"],
                    "Native host changed before stop")
            touched.append(node)
            docker("stop", "-t", "20", old["Id"])
            require(not inspect(old["Id"])["State"]["Running"] and
                    host_identity(root, name, False) == node["identity"],
                    "Native host not safely stopped")
        for path, file in files.items():
            maintenance_guard()
            require(regular(path).read_bytes() == file["original"], "Compose preimage drift")
            swapped.append(path)
            write_file(path, staged[path].read_bytes(), file["mode"])
        count = len(FORGE_NODES) - len(nodes)
        for node in nodes:
            maintenance_guard()
            require(image_inspect(tag)["Id"] == image_id, "Candidate image tag drift")
            compose_up(node["path"], node["project"], node["service"])
            count += 1
            wait_empty(count)
            current = inspect(node["name"])
            verify_native_runtime(root, node["name"], current, image_id, node["identity"])
            verify_unchanged_constraints(node["old"], current)
        maintenance_guard(4)
        require(all(inspect(name)["Image"] == image_id for name in FORGE_NODES),
                "Native rollout did not converge to the qualified image")
        print("NATIVE_FORGE_ROLLOUT_PASS", image_id, flush=True)
        settled = True
    except BaseException:
        if touched or swapped:
            try:
                # Do not destroy a game that appeared through a private local path.
                maintenance_guard()
                for node in touched:
                    name = node["name"]
                    running = name in names() and inspect(name)["State"]["Running"]
                    require(host_identity(root, name, running) == node["identity"],
                            "Rollback host identity drift")
                for path in swapped:
                    maintenance_guard()
                    file = files[path]
                    require(regular(path).read_bytes() in (file["original"], file["replacement"]),
                            "Compose changed outside the activation")
                    write_file(path, file["original"], file["mode"])
                for node in touched:
                    maintenance_guard()
                    require(image_inspect(node["old_ref"])["Id"] == node["old"]["Image"],
                            "Rollback image tag drift")
                    compose_up(node["path"], node["project"], node["service"])
                wait_empty(4)
                for node in touched:
                    current = inspect(node["name"])
                    verify_native_runtime(root, node["name"], current,
                                          node["old"]["Image"], node["identity"])
                    verify_unchanged_constraints(node["old"], current)
                require(verify_relay_boundary(relay_image_id) == relay_before,
                        "Relay changed during rollback")
                print("NATIVE_FORGE_ROLLBACK_VERIFIED", file=sys.stderr)
                settled = True
            except Exception:
                print("NATIVE_FORGE_ROLLBACK_NOT_VERIFIED", file=sys.stderr)
                raise
        else:
            settled = True
        raise
    finally:
        try:
            if ingress_closed:
                require(inspect(FRONTDOOR)["Id"] == front["Id"], "Ingress identity changed")
                if not inspect(front["Id"])["State"]["Running"]:
                    docker("start", front["Id"])
                require(inspect(front["Id"])["State"]["Running"], "Ingress restoration failed")
            if settled:
                end_recovery(root)
        finally:
            for temp in staged.values():
                temp.unlink(missing_ok=True)


def activate_forge(root, version, manifest_sha, image_id, commit, tree, relay_image_id,
                   base_image_id, base_version, base_manifest_sha, apply=False, *,
                   web_source=None):
    # The reconciler verifies input equivalence and qualifies the pair. Bind
    # each staged artifact to its own exact build identity, never to a
    # substituted revision. Legacy joint activation defaults to one source.
    expected_web = web_source if web_source is not None else (commit, tree)
    require(len(expected_web) == 2 and
            all(re.fullmatch(r"[a-f0-9]{40}", value) for value in expected_web),
            "Invalid expected Web source identity")
    # Verify both staged artifacts and the live configuration before touching hosts.
    target = verify_release(root, version, manifest_sha)
    current = live_version()
    require(re.fullmatch(r"[a-f0-9]{20}", base_version) and
            re.fullmatch(r"[a-f0-9]{64}", base_manifest_sha), "Invalid expected web base")
    require(current in (base_version, version), "Web base version changed; no activation")
    old = root / "releases" / current
    old_sha = digest(regular(old / "dist/offline-assets.json"))
    require(old_sha == (manifest_sha if current == version else base_manifest_sha),
            "Web base manifest changed; no activation")
    verify_live(current, old_sha)
    for path in ("Caddyfile", "dist/config.js"):
        require(regular(old / path).read_bytes() == regular(target / path).read_bytes(),
                "Runtime configuration changed")
    if web_source is not None or current != version:
        manifest = json.loads((target / "dist/offline-assets.json").read_bytes())
        require(any(e["url"] == "/forge-build-info.json" for e in manifest["files"]),
                "Web release lacks manifest-bound Forge identity")
        info = json.loads(regular(target / "dist/forge-build-info.json").read_bytes())
        require((info["sourceCommit"], info["sourceTree"]) == expected_web,
                "Web candidate differs from the qualified Web source")
    rotate_native(root, image_id, commit, tree, relay_image_id, base_image_id, apply)
    # The existing web switch rechecks idle and can defer if a user joins after
    # ingress reopens. Do not roll back a new native game just to switch the web.
    if current != version:
        empty_games(4)
        empty_authority()
    require(live_version() == current and digest(regular(old / "dist/offline-assets.json")) == old_sha,
            "Web base changed during native activation")
    activate(root, version, manifest_sha, apply)


def activate_web_from(root, version, manifest_sha, base_version, base_manifest_sha, apply=False):
    # A web-only engine update also needs a fresh exact base; it does not
    # require a native rotation or a different deployment lock.
    require(re.fullmatch(r"[a-f0-9]{20}", base_version) and
            re.fullmatch(r"[a-f0-9]{64}", base_manifest_sha), "Invalid expected web base")
    current = live_version()
    require(current in (base_version, version), "Web base version changed; no activation")
    old_sha = digest(regular(root / "releases" / current / "dist/offline-assets.json"))
    require(old_sha == (manifest_sha if current == version else base_manifest_sha),
            "Web base manifest changed; no activation")
    if current != version:
        empty_games(4)
        empty_authority()
    activate(root, version, manifest_sha, apply)


def main():
    # Recovery must work even when the public web or native inventory is down.
    # This is the same remote lock and authority as activation, not a new daemon.
    if sys.argv[1:] == ["--recover"]:
        with (ROOT / "relay-reconnect-rollout.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            print("RELEASE_RECOVERY", recover_release(ROOT), flush=True)
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="staged 20-character asset release version")
    parser.add_argument("manifest_sha256", help="SHA-256 of the staged offline-assets.json")
    parser.add_argument("--apply", action="store_true", help="activate; default is read-only preflight")
    parser.add_argument("--deck-only-from", help="require this live base and identical non-deck assets")
    parser.add_argument("--native-image-id", help="Qualified immutable native Forge image")
    parser.add_argument("--native-source-commit")
    parser.add_argument("--native-source-tree")
    parser.add_argument("--qualified-relay-image-id",
                        help="Immutable running relay image used to qualify the candidate")
    parser.add_argument("--native-from-image-id",
                        help="Expected current native image before the rotation")
    parser.add_argument("--web-source-commit", help="Qualified Web build revision for joint activation")
    parser.add_argument("--web-source-tree", help="Qualified Web build tree for joint activation")
    parser.add_argument("--web-from-version")
    parser.add_argument("--web-from-manifest-sha256")
    args = parser.parse_args()
    native = (args.native_image_id, args.native_source_commit,
              args.native_source_tree, args.qualified_relay_image_id, args.native_from_image_id)
    web_base = (args.web_from_version, args.web_from_manifest_sha256)
    web_source = (args.web_source_commit, args.web_source_tree)
    if any(value is not None for value in web_source) and (
            not all(web_source) or not all(native) or not all(web_base) or args.deck_only_from):
        parser.error("Web source requires both qualified identities in joint activation")
    if any(native) and (not all(native) or not all(web_base) or args.deck_only_from):
        parser.error("Native rotation requires candidate and exact live-base identities, no deck-only mode")
    if any(web_base) and (not all(web_base) or args.deck_only_from):
        parser.error("Exact web-base activation requires both base identities, no deck-only mode")
    def interrupted(signum, frame):
        raise KeyboardInterrupt("Activation interrupted")

    # An SSH hangup must enter the same rollback/finally path as termination.
    signal.signal(signal.SIGHUP, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    with (ROOT / "relay-reconnect-rollout.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(read_recovery(ROOT) is None, "Unresolved release recovery; no activation")
        if args.native_image_id:
            activate_forge(ROOT, args.version, args.manifest_sha256, *native, *web_base,
                           args.apply, web_source=web_source if all(web_source) else None)
        elif args.web_from_version:
            activate_web_from(ROOT, args.version, args.manifest_sha256, *web_base, args.apply)
        else:
            activate(ROOT, args.version, args.manifest_sha256, args.apply, args.deck_only_from)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit(f"WEB_RELEASE_STOPPED: {error}")
