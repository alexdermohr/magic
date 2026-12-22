#!/usr/bin/env python3
"""Reconcile committed Commander decks with the existing Commonserver web release.

Run on the Heim-PC with the reviewed Manabrew tooling and its dependencies.
The default is a cheap check; --apply builds, qualifies, stages and activates
only a changed deck collection. The existing remote activator owns the switch.
"""
import argparse
from contextlib import contextmanager
import fcntl
import functools
import hashlib
import importlib.util
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import runpy
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading

APP = Path(__file__).resolve().parents[2]
SCRIPTS = APP / "scripts"
ACTIVATOR = Path(__file__).with_name("activate-web-release.py")
SOURCE_URL = "https://github.com/alexdermohr/magic.git"
REMOTE = "commonserver"
RELEASES = "/home/alex/.local/share/manabrew-commonserver/releases"
WEB_URL = "http://127.0.0.1:18087"
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ClearAllForwardings=yes",
       "-o", "ConnectTimeout=10"]
BUILDER = runpy.run_path(str(SCRIPTS / "update-ipad-decks.py"))
snapshot = BUILDER["source_snapshot"]
exported_hashes = BUILDER["exported_hashes"]


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def command(argv, *, cwd=None, input=None, timeout=120, env=None):
    result = subprocess.run(argv, cwd=cwd, input=input, env=env, capture_output=True,
                            timeout=timeout)
    if result.stderr:
        sys.stderr.buffer.write(result.stderr)
    result.check_returncode()
    return result.stdout


def remote(*argv, input=None, timeout=120):
    return command([*SSH, "--", REMOTE, shlex.join(argv)], input=input, timeout=timeout)


def rsync(source, destination):
    command(["rsync", "-a", "-e", shlex.join(SSH), "--", str(source), str(destination)],
            timeout=900)


def refresh_source(source):
    if not source.exists():
        command(["git", "clone", "--depth=1", "--filter=blob:none", "--sparse",
                 "--single-branch", "--branch", "main", "--no-recurse-submodules",
                 SOURCE_URL, str(source)], timeout=300)
        command(["git", "-C", str(source), "sparse-checkout", "set", "decks"])
    require(source.is_dir() and not source.is_symlink(),
            "Invalid dedicated source checkout")
    git = ["git", "-C", str(source)]
    require(command([*git, "remote", "get-url", "origin"]).decode().strip() == SOURCE_URL,
            "Unexpected dedicated source origin")
    require(not command([*git, "status", "--porcelain", "--untracked-files=all"]).strip(),
            "Dedicated source checkout is not clean")
    command([*git, "fetch", "--depth=1", "origin", "main"], timeout=180)
    head = command([*git, "rev-parse", "FETCH_HEAD"]).decode().strip()
    require(re.fullmatch(r"[a-f0-9]{40}", head), "Invalid fetched Main revision")
    command([*git, "checkout", "--detach", head], timeout=180)
    revision, hashes = snapshot(source)
    require(revision == head, "Source revision mismatch")
    return revision, hashes


def refresh_release_source(source):
    # The release planner needs real ancestry and the complete committed build
    # context. Keep the old shallow deck-only checkout untouched on migration.
    if not source.exists():
        command(["git", "clone", "--single-branch", "--branch", "main",
                 "--no-recurse-submodules", SOURCE_URL, str(source)], timeout=600)
    require(source.is_dir() and not source.is_symlink(),
            "Invalid release source checkout")
    git = ["git", "-C", str(source)]
    require(command([*git, "remote", "get-url", "origin"]).decode().strip() == SOURCE_URL,
            "Unexpected release source origin")
    require(command([*git, "rev-parse", "--is-shallow-repository"]).strip() == b"false",
            "Release reconciliation requires complete Git ancestry")
    require(not command([*git, "status", "--porcelain", "--untracked-files=all"]).strip(),
            "Release source checkout is not clean")
    command([*git, "fetch", "origin", "main"], timeout=300)
    revision = command([*git, "rev-parse", "FETCH_HEAD"]).decode().strip()
    require(re.fullmatch(r"[a-f0-9]{40}", revision), "Invalid fetched Main revision")
    command([*git, "checkout", "--detach", revision], timeout=180)
    actual, hashes = snapshot(source)
    require(actual == revision, "Release source revision mismatch")
    return revision, hashes


def forge_tool():
    return runpy.run_path(str(Path(__file__).with_name("prepare-forge-release.py")))


def verify_prepared_forge(candidate, result, plan, tool):
    require(candidate.is_dir() and not candidate.is_symlink(),
            "Invalid Forge candidate directory")
    require(result["status"] == "built" and
            result["sourceCommit"] == plan["sourceCommit"] and
            result["sourceTree"] == plan["sourceTree"] and
            result["candidate"] == str(candidate),
            "Prepared Forge source identity differs from plan")
    components = plan["components"]
    if components in ("native", "both"):
        native_commit, native_tree = native_source(result)
        if (native_commit, native_tree) != (plan["sourceCommit"], plan["sourceTree"]):
            require(tool["reusable_native_image"](candidate / "source", plan["sourceCommit"],
                    "podman", result["nativeImageId"]) == (native_commit, native_tree),
                    "Prepared native Forge source is not equivalent")
        else:
            require(tool["verify_native_image"]("podman", result["nativeImageId"],
                    native_commit, native_tree) == result["nativeImageId"],
                    "Prepared native Forge image is unavailable")
    if components in ("web", "both"):
        dist = candidate / "source/apps/manabrew/dist"
        require(result["webDist"] == str(dist), "Unexpected candidate web directory")
        # Share the complete inventory verifier with the remote activator.
        # The WebImage check below additionally binds the compiled engine.
        runpy.run_path(str(ACTIVATOR))["verify_dist"](
            dist, result["webVersion"], result["webManifestSha256"])
        require(tool["reusable_webimage"](candidate / "source", candidate,
                plan["sourceCommit"], result["webBuildInfoSha256"]) is not None,
                "Prepared WebImage source or payload cannot be verified")


def compatible_candidate(candidates, source, plan, tool):
    components = plan["components"]
    exact = candidates / (plan["sourceCommit"] + "-" + components)
    if exact.exists() or exact.is_symlink():
        return exact, plan
    # Keep the existing artifact directory/record as the only local index.
    # An equivalent candidate keeps its original exact build identity.
    relevant = {"native"} if components == "native" else {"web", "decks", "webimage"}
    if components == "both":
        relevant.add("native")
    # A fully built candidate can also complete a deferred web or native
    # phase. Do not compile the same component again after a partial rollout.
    choices = list(candidates.glob("*-" + components))
    if components != "both":
        choices += list(candidates.glob("*-both"))
    choices.sort(key=lambda p: (not p.name.startswith(plan["sourceCommit"] + "-"), p.name))
    for candidate in choices:
        match = re.fullmatch(r"([a-f0-9]{40})-(?:native|web|both)", candidate.name)
        if not match:
            continue
        commit = match[1]
        try:
            paths = tool["changes_since"](source, commit, plan["sourceCommit"])
            _, tree = tool["identity"](source, commit)
        except (ValueError, subprocess.CalledProcessError):
            # Unknown or non-ancestor provenance never authorizes reuse.
            continue
        if any(relevant & tool["impact"](path, source, commit, plan["sourceCommit"]) for path in paths):
            continue
        return candidate, {**plan, "sourceCommit": commit, "sourceTree": tree}
    return exact, plan


def native_source(result):
    return (result.get("nativeSourceCommit", result["sourceCommit"]),
            result.get("nativeSourceTree", result["sourceTree"]))


def find_reusable_native(candidates, source, target, tool):
    # An interrupted web build can leave a completed, source-bound native OCI
    # image. Reuse its exact identity only across native-input-equivalent
    # revisions, without changing or deleting the failed build directory.
    for path in sorted(candidates.glob("*/native-image.id"), reverse=True):
        prior = path.parent
        match = re.fullmatch(r"([a-f0-9]{40})-(?:native|both)", prior.name)
        if not match or prior.is_symlink() or path.is_symlink() or not path.is_file():
            continue
        try:
            iid = tool["image_id"](path.read_text())
            commit, tree = tool["reusable_native_image"](source, target, "podman", iid)
            record = prior / "prepared.json"
            if record.is_file() and not record.is_symlink():
                result = json.loads(record.read_bytes())
                if (result["sourceCommit"] != match[1] or result["nativeImageId"] != iid
                        or native_source(result) != (commit, tree)):
                    continue
            elif commit != match[1]:
                continue
            return iid
        except (ValueError, KeyError, OSError, subprocess.CalledProcessError):
            continue
    return None


def find_reusable_webimage(candidates, source, plan, tool):
    # Reuse the already deployed engine, not merely a locally asserted cache
    # identity. A prior candidate's metadata may describe a different PWA.
    live = plan.get("live", {}).get("webBuildInfo")
    if plan.get("webImageSourceChanged", True) or not live:
        return None
    expected = tuple(live[key] for key in ("forgeWebImageSourceCommit",
        "forgeWebImageSourceTree", "forgeWebImageSha256", "forgeWebImageJsSha256"))
    for record in sorted(candidates.glob("*/prepared.json"), reverse=True):
        candidate = record.parent
        match = re.fullmatch(r"([a-f0-9]{40})-(?:web|both)", candidate.name)
        if not match or candidate.is_symlink() or record.is_symlink() or not record.is_file():
            continue
        try:
            result = json.loads(record.read_bytes())
            if (result["status"] != "built" or result["sourceCommit"] != match[1]
                    or result["candidate"] != str(candidate)
                    or result["forgeWebImageSourceCommit"] != expected[0]
                    or result["forgeWebImageSha256"] != expected[2]
                    or result["forgeWebImageJsSha256"] != expected[3]):
                continue
            digest = result["webBuildInfoSha256"]
            prior = tool["reusable_webimage"](source, candidate, plan["sourceCommit"], digest)
            # The existing verifier binds the manifest, Git ancestry/tree,
            # raw JS/WASM bytes and the absence of changed engine inputs.
            if prior is not None and prior[1:] == expected:
                return candidate, digest
        except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError):
            continue
    return None


def prepare_forge_candidate(root, source, revision, apply=False, *, routine_only=False):
    tool = forge_tool()
    plan = tool["plan_live"](source, revision, tool["live_snapshot"](remote))
    components = plan["components"]
    summary = {"status": "unchanged" if components == "none" else "planned",
               "components": components, "sourceCommit": plan["sourceCommit"],
               "sourceTree": plan["sourceTree"],
               "relayCompatibilityReview": plan["relayCompatibilityReview"]}
    if apply and routine_only:
        relay = relay_identity(source, tool)
        if not routine_compatible(source, revision, relay, tool, plan):
            return {**summary, "status": "deferred", "relayCompatibilityReview": True,
                    "reason": "relay compatibility review required"}
    if components == "none" or not apply:
        return summary
    candidates = root / "forge-candidates"
    candidates.mkdir(mode=0o700, exist_ok=True)
    require(candidates.is_dir() and not candidates.is_symlink(),
            "Invalid Forge candidate root")
    candidate, candidate_plan = compatible_candidate(candidates, source, plan, tool)
    record = candidate / "prepared.json"
    if (candidate_plan["sourceCommit"] != plan["sourceCommit"]
            or candidate.exists() or candidate.is_symlink()):
        require(candidate.is_dir() and not candidate.is_symlink(),
                "Invalid Forge candidate directory")
        # A previous interrupted or failed build is not permission to overwrite
        # its output or repeat an expensive compiler invocation blindly.
        require(record.is_file() and not record.is_symlink(),
                "Incomplete Forge candidate; retain existing build evidence")
        result = json.loads(record.read_bytes())
        verify_prepared_forge(candidate, result, candidate_plan, tool)
        return {**summary, "status": "prepared", "reused": True,
                "candidateSourceCommit": candidate_plan["sourceCommit"],
                "candidateSourceTree": candidate_plan["sourceTree"],
                "candidate": str(candidate), "activation": "not-attempted"}
    reuse_native = (find_reusable_native(candidates, source, plan["sourceCommit"], tool)
                    if components in ("native", "both") else None)
    options = {}
    if reuse_native:
        options["reuse_native"] = reuse_native
    if components in ("web", "both"):
        reuse_web = find_reusable_webimage(candidates, source, plan, tool)
        if reuse_web:
            options["reuse_webimage"], options["reuse_info_sha"] = reuse_web
    result = tool["prepare"](source, candidate, revision, components, "podman", **options)
    verify_prepared_forge(candidate, result, plan, tool)
    pending = candidate / "prepared.json.tmp"
    with pending.open("x") as stream:
        json.dump(result, stream, sort_keys=True)
        stream.write(chr(10))
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(pending, record)
    return {**summary, "status": "prepared", "reused": False,
            "candidateSourceCommit": plan["sourceCommit"],
            "candidateSourceTree": plan["sourceTree"],
            "candidate": str(candidate), "activation": "not-attempted"}


def live_state():
    def fetch(name):
        return remote("curl", "--fail", "--silent", "--show-error", "--max-time",
                      "30", WEB_URL + "/" + name, timeout=45)

    manifest_bytes = fetch("offline-assets.json")
    manifest = json.loads(manifest_bytes)
    version = manifest["version"]
    require(isinstance(version, str) and re.fullmatch(r"[a-f0-9]{20}", version),
            "Invalid active web version")
    entries = [e for e in manifest["files"] if e["url"] == "/personal-decks.json"]
    require(len(entries) == 1, "Missing or duplicate active deck payload")
    payload = fetch("personal-decks.json")
    require(len(payload) == entries[0]["bytes"] and sha(payload) == entries[0]["sha256"],
            "Active deck payload does not match manifest; release may have changed")
    return version, sha(manifest_bytes), exported_hashes(json.loads(payload))


def busy_hint():
    # Optimization only: a connected seat avoids an unnecessary expensive
    # candidate build. The existing remote activator still owns idle admission.
    metrics = remote("curl", "--fail", "--silent", "--show-error", "--max-time",
                     "10", "http://127.0.0.1:19444/metrics", timeout=20).decode()
    return any(re.fullmatch(r'manabrew_relay_connections\{kind="(?:human|bot)"\} [1-9][0-9]*',
                            line) for line in metrics.splitlines())


def copy_base(work, live):
    version, manifest_sha, _ = live
    base = work / "base"
    base.mkdir()
    rsync(f"{REMOTE}:{RELEASES}/{version}/dist/", str(base) + "/")
    require(sha((base / "offline-assets.json").read_bytes()) == manifest_sha,
            "Copied base differs from active manifest")
    rsync(f"{REMOTE}:{RELEASES}/{version}/Caddyfile", work / "Caddyfile")
    return base


def build_candidate(source, work, live, revision, hashes):
    require(importlib.util.find_spec("PIL") is not None,
            "Deck generation needs Python with Pillow")
    base = copy_base(work, live)
    release = work / "release"
    release.mkdir()
    dist = release / "dist"
    result = json.loads(command([sys.executable, str(SCRIPTS / "update-ipad-decks.py"),
                                 str(base), str(dist), "--source", str(source)],
                                timeout=1800))
    require(result["status"] == "built" and result["baseVersion"] == live[0]
            and result["revision"] == revision and result["freshCardData"] is True,
            "Unexpected deck builder result")
    require(result["candidate"] == str(dist) and result["decks"] == len(hashes),
            "Incomplete deck candidate")
    version = result["version"]
    require(isinstance(version, str) and re.fullmatch(r"[a-f0-9]{20}", version),
            "Invalid deck candidate version")
    require(version != live[0], "Changed deck collection did not produce a new release")
    require(exported_hashes(json.loads((dist / "personal-decks.json").read_bytes())) == hashes,
            "Candidate deck hashes differ from committed sources")
    (release / "Caddyfile").write_bytes((work / "Caddyfile").read_bytes())
    return release, version, sha((dist / "offline-assets.json").read_bytes())


FORMAT_CHECK = """
import { createServer } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const app = await createServer({configFile:false,root:process.cwd(),
  server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true,include:[]},
  resolve:{alias:{"@":resolve("src")}},
  appType:"custom"});
try {
  const {getFormat,validateDeckSections} = await app.ssrLoadModule("/src/lib/formats.ts");
  const payload = JSON.parse(readFileSync(process.argv[1],"utf8"));
  const format = getFormat("commander");
  const invalid = payload.decks.map(x=>({slug:x.slug,...validateDeckSections({deck:x.deck},format)}))
    .filter(x=>!x.legal);
  if(invalid.length){ console.error(JSON.stringify(invalid)); process.exitCode=1; }
  else console.log(JSON.stringify({legal:payload.decks.length}));
} finally { await app.close(); }
"""


@contextmanager
def worker_origin(dist):
    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.split("?", 1)[0] == "/offline-setup.html":
                # The existing matrix drives the actual Forge worker directly,
                # not the installer UI. No production config or user profile.
                body = b"<!doctype html><meta charset=utf-8><title>Forge deck matrix</title>"
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                super().do_GET()

        def end_headers(self):
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0),
                             functools.partial(Handler, directory=str(dist))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


def qualify(release, version, revision, count):
    dist = release / "dist"
    result = json.loads(command(["node", "--input-type=module", "-e", FORMAT_CHECK,
                                 str(dist / "personal-decks.json")], cwd=APP))
    require(result["legal"] == count, "Incomplete Commander format validation")
    env = os.environ.copy()
    if not env.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"):
        browser = shutil.which("google-chrome") or shutil.which("chromium")
        if browser:
            env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"] = browser
    with worker_origin(dist) as origin:
        try:
            output = command(["node", str(SCRIPTS / "test-ipad-deck-start-matrix.mjs"), origin],
                             cwd=APP, timeout=3600, env=env).decode()
        except subprocess.CalledProcessError as error:
            sys.stderr.buffer.write(error.stdout or b"")
            raise
    sys.stderr.write(output)
    return matrix_acceptance(output, version, revision, count)


def matrix_acceptance(output, version, revision, count):
    prefix = "FORGE_PERSONAL_START_MATRIX "
    summaries = [json.loads(line[len(prefix):]) for line in output.splitlines()
                 if line.startswith(prefix)]
    require(len(summaries) == 1, "Missing or duplicate Forge matrix summary")
    data = summaries[0]
    require(data["manifest"] == version and data["deckRevision"] == revision
            and data["tested"] == data["passed"] == count
            and not data["failed"] and not data["pageErrors"],
            "Forge matrix did not qualify the exact full deck candidate")
    return data


def stage_release(release, version, manifest_sha):
    target = f"{RELEASES}/{version}"
    temporary = remote("mktemp", "-d", f"{RELEASES}/.deck-sync-{version}-XXXXXX").decode().strip()
    require(re.fullmatch(re.escape(RELEASES) + r"/\.deck-sync-" + version + r"-[A-Za-z0-9]{6}",
                         temporary), "Unexpected remote staging path")
    try:
        rsync(str(release) + "/", f"{REMOTE}:{temporary}/")
        # Never overwrite an existing immutable release. The activator verifies
        # the complete remote inventory before any service change.
        remote("mv", "-T", "--no-clobber", "--", temporary, target)
        actual = remote("sha256sum", target + "/dist/offline-assets.json").decode().split()[0]
        require(actual == manifest_sha, "Remote staged manifest mismatch")
    finally:
        # Only the exact mktemp-owned staging path; never a published release.
        remote("rm", "-rf", "--", temporary)


def activate(version, manifest_sha, base_version):
    try:
        output = remote("python3", "-", version, manifest_sha, "--deck-only-from",
                        base_version, "--apply", input=ACTIVATOR.read_bytes(), timeout=240)
    except subprocess.CalledProcessError as error:
        # Only the existing activator's explicit pre-switch refusals are
        # expected deferrals. All other failures must remain visible.
        expected = (b"WEB_RELEASE_STOPPED: Connected human or bot; no activation",
                    b"WEB_RELEASE_STOPPED: Deck-only base version is no longer active")
        if (error.stderr or b"").strip() in expected:
            return False
        raise
    sys.stderr.buffer.write(output)
    require(b"WEB_ONLY_ROLLOUT_PASS " in output or b"ALREADY_ACTIVE " in output,
            "Web activation did not report success")
    return True


def reconcile(root, apply=False, *, source=None, refresh=None):
    source = source if source is not None else root / "source"
    refresh = refresh if refresh is not None else refresh_source
    revision, hashes = refresh(source)
    live = live_state()
    if live[2] == hashes:
        return {"status": "unchanged", "version": live[0], "revision": revision,
                "decks": len(hashes)}
    differences = sorted(k for k in set(hashes) | set(live[2])
                         if hashes.get(k) != live[2].get(k))
    summary = {"status": "changed", "baseVersion": live[0], "revision": revision,
               "decks": len(hashes), "changedDecks": differences}
    if not apply:
        return summary
    if busy_hint():
        return {**summary, "status": "deferred", "reason": "connected seats"}
    with tempfile.TemporaryDirectory(prefix="candidate-", dir=root) as temp:
        release, version, manifest_sha = build_candidate(source, Path(temp), live,
                                                          revision, hashes)
        qualify(release, version, revision, len(hashes))
        # Unrelated Main commits need not invalidate an identical deck set.
        _, current_hashes = refresh(source)
        if current_hashes != hashes:
            return {**summary, "status": "deferred", "reason": "deck source changed"}
        if live_state() != live:
            return {**summary, "status": "deferred", "reason": "live base changed"}
        if busy_hint():
            return {**summary, "status": "deferred", "reason": "connected seats"}
        stage_release(release, version, manifest_sha)
        # Transfer may take time. Recheck source immediately before activation;
        # the remote activation lock independently binds the live base.
        _, current_hashes = refresh(source)
        if current_hashes != hashes:
            return {**summary, "status": "deferred", "reason": "deck source changed"}
        if not activate(version, manifest_sha, live[0]):
            return {**summary, "status": "deferred", "reason": "remote activation refused"}
        published = live_state()
        require(published == (version, manifest_sha, hashes), "Live deck release readback mismatch")
        return {**summary, "status": "activated", "version": version,
                "manifestSha256": manifest_sha}


def relay_identity(source, tool):
    row = remote("sudo", "-n", "docker", "inspect", "--format",
                 "{{.Id}} {{.Image}} {{.State.Running}}",
                 "manabrew-commonserver-relay", timeout=60).decode().split()
    require(len(row) == 3 and row[2] == "true" and re.fullmatch(r"[a-f0-9]{64}", row[0]),
            "Relay identity unavailable")
    iid = tool["image_id"](row[1])
    labels = remote("sudo", "-n", "docker", "image", "inspect", "--format",
                    '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}} '
                    '{{index .Config.Labels "net.commonthing.magic.source-tree"}}',
                    iid, timeout=60).decode().split()
    require(len(labels) == 3 and tool["image_id"](labels[0]) == iid and
            re.fullmatch(r"[a-f0-9]{40}", labels[1]) and
            tool["identity"](source, labels[1]) == (labels[1], labels[2]),
            "Relay source identity unavailable")
    return {"containerId": row[0], "imageId": iid, "sourceCommit": labels[1],
            "sourceTree": labels[2]}


# #197: #346 and #347 changed the client only. The deployed relay already
# passed gameplay with this native image (71c3df3a5f5f5e62008a). Bind the
# review to the actual engines and the reviewed Git ancestor, never a tag.
REVIEWED_WEB = "75882a2345c174d3c5a9d2375122504a8c9ac2b5"
QUALIFIED_ENGINE = "c74524240c55aac47f82f160b7d6b1fda8aa181b"
QUALIFIED_NATIVE = "sha256:3a6d1379984880a042f9c4e5d4b9dffb2a2e4ec152bdcfde12b6acf43d663a0e"
QUALIFIED_RELAY = "sha256:37e6141f8a760e7ef2a7bc047818d50f4609874ebf14fb797e885891e4a51127"
RELAY_SOURCE = "d51a523dcf13cf53203efa1d41040614741e7bf5"
QUALIFIED_WEBIMAGE = {
    "forgeWebImageSourceCommit": QUALIFIED_ENGINE,
    "forgeWebImageJsSha256": "6b2f8f7f31c1ed7a439e4d8119cce81b24b9062649c8415fca124ef0f71c6bde",
    "forgeWebImageSha256": "543dabbe11e783fade12b6c72a124dfdb0d02e4ca18327f398d93e5daa5dfd1b",
}


# #350 only changes the local diagnostic projection. The old and new audit
# must both match. All other runtime deltas still need their own review.
COMBAT_AUDIT = "apps/manabrew/manabrew-rs/crates/self-hosted-node/src/engine_backend/java_backend/decision_audit.rs"
COMBAT_AUDIT_DIGESTS = (
    "c069272a7d8d594075ab33251ef7a976cd29e7c1d307cd72ff9988b0f96344c3",
    "6d25d60db9dc93bc6f9a68330b34cedb0c57d2c645d2152eff6c493ea831b630",
)


def reviewed_engine_base(plan, relay):
    live = plan.get("live", {})
    nodes = live.get("nativeNodes", {})
    info = live.get("webBuildInfo") or {}
    return (relay.get("sourceCommit") == RELAY_SOURCE and relay.get("imageId") == QUALIFIED_RELAY
            and plan.get("webImageSourceChanged") is False
            and bool(nodes) and all(node.get("sourceCommit") == QUALIFIED_ENGINE
                                    and node.get("imageId") == QUALIFIED_NATIVE
                                    for node in nodes.values())
            and all(info.get(k) == v for k, v in QUALIFIED_WEBIMAGE.items()))


# Qualify both #353 harnesses against the existing relay. #363 adds a server-only
# queue switch and #365 retries native flock contention. Wire and journal formats are unchanged.
# Through #370: offline asset queue, image retry and deck data only beyond
# the reviewed release tooling. Keep all live-image and descendant checks.
PROFILE_RELEASE = "fba3a334f1481b3aa64a9467d6658b29f85c9262"
PROFILE_BASE = "c8119595c0c3b728cafeb4a73b38f5c41e48ec63"
PROFILE_NATIVE = "sha256:feb0176770e0f6f139a5b08f79fb4eebffc162c9d90f80401b5c4fb0a7831958"


def reviewed_profile_release(source, target, relay, tool, plan):
    live = plan.get("live") or {}
    nodes = live.get("nativeNodes") or {}
    info = live.get("webBuildInfo") or {}
    if not (plan.get("sourceCommit") == target and plan.get("components") == "both"
            and plan.get("webImageSourceChanged") is True
            and relay.get("sourceCommit") == RELAY_SOURCE and relay.get("imageId") == QUALIFIED_RELAY
            and info.get("sourceCommit") == PROFILE_BASE
            and all(info.get(k) == v for k, v in QUALIFIED_WEBIMAGE.items())
            and nodes and all(node.get("sourceCommit") == PROFILE_BASE
                              and node.get("imageId") == PROFILE_NATIVE for node in nodes.values())):
        return False
    try:
        # changes_since also requires the reviewed commit to be an ancestor.
        paths = tool["changes_since"](source, PROFILE_RELEASE, target)
    except (ValueError, subprocess.CalledProcessError):
        return False
    return set(paths) <= {
        "apps/manabrew/ops/commonserver/prepare-forge-release.py",
        "apps/manabrew/ops/commonserver/reconcile-deck-release.py",
        "apps/manabrew/ops/commonserver/test_deck_reconcile.py",
    }


def routine_compatible(source, target, relay, tool, plan=None):
    baseline = relay["sourceCommit"]
    paths = tool["changes_since"](source, baseline, target)
    if plan and reviewed_profile_release(source, target, relay, tool, plan):
        return True
    if plan and plan.get("sourceCommit") == target and reviewed_engine_base(plan, relay):
        # changes_since checks ancestry. Future protocol or unreviewed
        # client deltas still defer, including a revert to older contents.
        baseline = REVIEWED_WEB
        paths = tool["changes_since"](source, baseline, target)
        if plan.get("components") in ("both", "native"):
            if COMBAT_AUDIT not in paths or not tool["reviewed_transition"](
                    source, baseline, target, COMBAT_AUDIT, COMBAT_AUDIT_DIGESTS):
                return False
            return all(tool["impact"](path, source, baseline, target) <= {"web", "decks"}
                       for path in paths if path != COMBAT_AUDIT)
        if plan.get("components") not in ("web", "none"):
            return False
    elif plan and plan.get("components") in ("web", "none"):
        # The live client already runs against this relay; review newer deltas only.
        web = ((plan.get("live") or {}).get("webBuildInfo") or {}).get("sourceCommit") or ""
        try:
            web, _ = tool["identity"](source, web)
            tool["changes_since"](source, baseline, web)
            baseline, paths = web, tool["changes_since"](source, web, target)
        except (ValueError, subprocess.CalledProcessError):
            pass
    return not any("relay-review" in tool["impact"](p, source, baseline, target) for p in paths)


def live_payload(live, filename):
    raw = remote("curl", "--fail", "--silent", "--show-error", "--max-time",
                 "30", WEB_URL + "/offline-assets.json", timeout=45)
    require(sha(raw) == live["webManifestSha256"], "Live manifest changed")
    entries = [e for e in json.loads(raw)["files"] if e["url"] == "/" + filename]
    require(len(entries) == 1, "Missing or duplicate live payload")
    data = remote("curl", "--fail", "--silent", "--show-error", "--max-time",
                  "30", WEB_URL + "/" + filename, timeout=45)
    require(sha(data) == entries[0]["sha256"] and len(data) == entries[0]["bytes"],
            "Live payload differs from manifest")
    return data


def prepare_forge_web(candidate, result, live, deck_hashes):
    verify = runpy.run_path(str(ACTIVATOR))["verify_dist"]
    original = candidate / "source/apps/manabrew/dist"
    manifest = verify(original, result["webVersion"], result["webManifestSha256"])
    require(exported_hashes(json.loads((original / "personal-decks.json").read_bytes()))
            == deck_hashes, "Forge candidate deck sources changed")
    config = live_payload(live, "config.js")
    caddy = remote("cat", f"{RELEASES}/{live['webVersion']}/Caddyfile")
    stage = candidate / "commonserver-stage"
    if not stage.exists() and not stage.is_symlink():
        with tempfile.TemporaryDirectory(prefix=".web-stage-", dir=candidate) as temp:
            path = Path(temp) / "release"
            path.mkdir(mode=0o700)
            command(["cp", "-a", "--reflink=auto", str(original), str(path / "dist")],
                    timeout=300)
            (path / "dist/config.js").write_bytes(config)
            (path / "Caddyfile").write_bytes(caddy)
            command(["node", str(SCRIPTS / "generate-offline-assets.mjs"), str(path / "dist")],
                    timeout=300)
            path.rename(stage)
    require(stage.is_dir() and not stage.is_symlink(), "Invalid Forge web stage")
    dist = stage / "dist"
    raw = (dist / "offline-assets.json").read_bytes()
    version, digest = json.loads(raw)["version"], sha(raw)
    actual = verify(dist, version, digest)
    require((stage / "Caddyfile").is_file() and not (stage / "Caddyfile").is_symlink()
            and (stage / "Caddyfile").read_bytes() == caddy
            and (dist / "config.js").read_bytes() == config, "Staged runtime configuration changed")
    # Only the existing runtime configuration may differ from the qualified
    # source build; all other inventory entries retain their exact bytes.
    assets = lambda m: {e["url"]: e for e in m["files"] if e["url"] != "/config.js"}
    require(assets(actual) == assets(manifest), "Web stage changes non-configuration assets")
    return stage, version, digest


def qualification(candidate, kind, binding, check):
    # Evidence is artifact-local and binds actual inputs, including the
    # installed qualification code. No second deployment state registry.
    key = sha(json.dumps(binding, sort_keys=True, separators=(",", ":")).encode())
    record = candidate / (f"qualification-{kind}-{key}.json")
    if record.exists() or record.is_symlink():
        require(record.is_file() and not record.is_symlink(), "Invalid qualification evidence")
        previous = json.loads(record.read_bytes())
        require(previous.get("binding") == binding and previous.get("status") == "passed",
                "Existing qualification did not pass; retain evidence, no blind retry")
        return previous["result"]
    def persist(status, result):
        data = {"binding": binding, "status": status, "result": result}
        with record.open("x") as stream:
            json.dump(data, stream, sort_keys=True)
            stream.write(chr(10))
            stream.flush()
            os.fsync(stream.fileno())
    try:
        result = check()
    except Exception as error:
        # Keep the error class only: never copy runtime credentials from a
        # subprocess failure into candidate metadata.
        persist("failed", {"errorType": type(error).__name__})
        raise
    persist("passed", result)
    return result


def web_qualification_binding(stage, version, digest, candidate, result, deck_hashes):
    # The deck export can predate a UI-only build. Preserve its true origin
    # rather than changing the export or conflating two independent revisions.
    dist = stage / "dist"
    raw = (dist / "offline-assets.json").read_bytes()
    manifest = json.loads(raw)
    require(sha(raw) == digest and manifest["version"] == version,
            "Web qualification manifest changed")
    payload = (dist / "personal-decks.json").read_bytes()
    entries = [e for e in manifest["files"] if e["url"] == "/personal-decks.json"]
    require(len(entries) == 1 and entries[0]["sha256"] == sha(payload)
            and entries[0]["bytes"] == len(payload),
            "Deck export differs from qualification manifest")
    data = json.loads(payload)
    revision = data["revision"]
    source = candidate / "source"
    require(isinstance(revision, str) and re.fullmatch(r"[a-f0-9]{40}", revision)
            and snapshot(source) == (result["sourceCommit"], deck_hashes)
            and exported_hashes(data) == deck_hashes,
            "Deck export differs from committed candidate sources")
    # Prove provenance even when the export and web client differ.
    git = ["git", "-C", str(source)]
    command([*git, "merge-base", "--is-ancestor", revision, result["sourceCommit"]])
    command([*git, "diff", "--quiet", revision, result["sourceCommit"], "--",
             ":(glob)decks/*/current.txt"])
    return {"manifestSha256": digest, "sourceCommit": result["sourceCommit"],
            "deckRevision": revision, "deckSha256": sha(payload),
            "deckCount": len(deck_hashes), "tools": {
                name: sha((SCRIPTS / name).read_bytes()) for name in
                ("test-ipad-deck-start-matrix.mjs", "test-ipad-webkit-offline-series.py")},
            "reconciler": sha(Path(__file__).read_bytes())}


def webkit_acceptance(output, version):
    prefix = "WEBKIT27_UI_ORIGIN_DOWN_RESULT "
    summaries = [json.loads(line[len(prefix):]) for line in output.splitlines()
                 if line.startswith(prefix)]
    require(len(summaries) == 1, "Missing real WebKit acceptance")
    data = summaries[0]
    require(data["manifest"] == version and data["passed"] >= 8 and
            not data["pageErrors"] and not data["crashes"] and not data["forgeErrors"],
            "WebKit did not qualify the exact release")
    return data


def web_qualification(stage, version, digest, candidate, result, deck_hashes):
    binding = web_qualification_binding(stage, version, digest, candidate, result, deck_hashes)
    def check():
        qualify(stage, version, binding["deckRevision"], len(deck_hashes))
        output = command([sys.executable, "-B", str(SCRIPTS / "test-ipad-webkit-offline-series.py"),
                          str(stage / "dist")], cwd=APP, timeout=1500).decode()
        data = webkit_acceptance(output, version)
        return {"version": version, "passed": data["passed"],
                "deckCount": len(deck_hashes)}
    # Missing runner dependencies are not a failed artifact qualification.
    command(["node", "--input-type=module", "-e",
             "await import('vite'); await import('playwright');"], cwd=APP)
    return qualification(candidate, "web", binding, check)


def local_relay_image(relay, tool):
    iid = relay["imageId"]
    status = subprocess.run(["podman", "image", "exists", iid], capture_output=True,
                            timeout=60)
    if status.returncode == 1:
        with tempfile.TemporaryDirectory(prefix="manabrew-relay-import-") as temp:
            archive = Path(temp) / "relay.tar"
            with archive.open("xb") as stream:
                subprocess.run([*SSH, "--", REMOTE,
                                shlex.join(["sudo", "-n", "docker", "save", iid])],
                               stdout=stream, check=True, timeout=900)
            command(["podman", "load", "-i", str(archive)], timeout=900)
    else:
        status.check_returncode()
    rows = json.loads(command(["podman", "image", "inspect", iid]))
    require(len(rows) == 1 and tool["image_id"](rows[0]["Id"]) == iid,
            "Local relay artifact identity mismatch")
    config = rows[0]["Config"]
    labels = config.get("Labels") or {}
    require(config.get("Entrypoint") and Path(config["Entrypoint"][0]).name == "manabrew-server"
            and labels.get("org.opencontainers.image.revision") == relay["sourceCommit"]
            and labels.get("net.commonthing.magic.source-tree") == relay["sourceTree"],
            "Local relay artifact role or source mismatch")


def native_qualification(candidate, result, relay, tool, payload):
    script = Path(__file__).with_name("qualify-forge-release.mjs")
    binding = {"nativeImageId": result["nativeImageId"], "relayImageId": relay["imageId"],
               "deckHash": sha(payload), "qualifier": sha(script.read_bytes()),
               "fixture": sha((SCRIPTS / "forge-tests/journal-fixture.mjs").read_bytes())}
    def check():
        local_relay_image(relay, tool)
        with tempfile.TemporaryDirectory(prefix="manabrew-native-qualification-") as temp:
            decks = Path(temp) / "personal-decks.json"
            decks.write_bytes(payload)
            output = command(["node", str(script), binding["nativeImageId"],
                              binding["relayImageId"], str(decks)], timeout=480).decode()
        prefix = "FORGE_RELEASE_NATIVE_PASS "
        summaries = [json.loads(line[len(prefix):]) for line in output.splitlines()
                     if line.startswith(prefix)]
        require(len(summaries) == 1, "Missing native gameplay qualification")
        data = summaries[0]
        require(data["nativeImage"] == binding["nativeImageId"] and
                data["relayImage"] == binding["relayImageId"] and
                data["deckHash"] == binding["deckHash"] and data["mulligan"] and
                data["regularDecision"] and data["reclaimed"] and data["botsReleased"],
                "Native game did not qualify the exact artifacts")
        return data
    return qualification(candidate, "native", binding, check)


def stage_native(result, tool):
    commit, tree = native_source(result)
    iid = result["nativeImageId"]
    tool["verify_native_image"]("podman", iid, commit, tree)
    tag = "localhost/manabrew-forge-candidate:" + commit
    listed = remote("sudo", "-n", "docker", "image", "ls", "--filter", "reference="+tag,
                    "--format", "{{.Repository}}:{{.Tag}}", timeout=60).decode().splitlines()
    if listed:
        require(listed == [tag], "Ambiguous remote native image tag")
    else:
        require(tool["image_id"](command(["podman", "image", "inspect", tag,
                                         "--format", "{{.Id}}"]).decode()) == iid,
                "Local candidate tag differs from immutable image")
        with tempfile.TemporaryDirectory(prefix="manabrew-native-transfer-") as temp:
            archive = Path(temp) / "candidate.tar"
            command(["podman", "save", "--format", "docker-archive", "-o", str(archive), tag],
                    timeout=900)
            with archive.open("rb") as stream:
                subprocess.run([*SSH, "--", REMOTE, "sudo -n docker load"],
                               stdin=stream, check=True, timeout=900)
    actual = remote("sudo", "-n", "docker", "image", "inspect", "--format", "{{.Id}}",
                    tag, timeout=60).decode().strip()
    require(actual == iid, "Remote native artifact differs from qualified image")


def stage_forge_web(stage, version, digest):
    # A successful prior transfer needs no second copy. The guarded remote
    # activator independently verifies every file, not just this digest.
    existing = remote("python3", "-B", "-c",
        "from pathlib import Path; import hashlib,sys; p=Path(sys.argv[1]); "
        "print(hashlib.sha256((p/'dist/offline-assets.json').read_bytes()).hexdigest() "
        "if p.is_dir() else 'missing')", f"{RELEASES}/{version}").decode().strip()
    if existing == "missing":
        stage_release(stage, version, digest)
    else:
        require(existing == digest, "Remote release version already has different contents")


def activate_prepared(components, result, live, relay, version, digest):
    args = ["python3", "-B", "-", version, digest, "--web-from-version", live["webVersion"],
            "--web-from-manifest-sha256", live["webManifestSha256"], "--apply"]
    if components in ("native", "both"):
        bases = {n["imageId"] for n in live["nativeNodes"].values()} - {result["nativeImageId"]}
        require(len(bases) <= 1, "Ambiguous mixed native base; explicit recovery required")
        base = next(iter(bases), result["nativeImageId"])
        native_commit, native_tree = native_source(result)
        args += ["--native-image-id", result["nativeImageId"], "--native-source-commit",
                 native_commit, "--native-source-tree", native_tree,
                 "--qualified-relay-image-id", relay["imageId"], "--native-from-image-id", base]
        if components == "both":
            # The verified prepared result binds the actual Web build. Native
            # may retain an earlier, input-equivalent OCI source identity.
            args += ["--web-source-commit", result["sourceCommit"],
                     "--web-source-tree", result["sourceTree"]]
    try:
        output = remote(*args, input=ACTIVATOR.read_bytes(), timeout=1200)
    except subprocess.CalledProcessError as error:
        expected = (b"WEB_RELEASE_STOPPED: Connected human or bot; no activation",
                    b"WEB_RELEASE_STOPPED: Retained game or missing room metrics; no activation",
                    b"WEB_RELEASE_STOPPED: Retained or invalid relay authority; no activation",
                    b"WEB_RELEASE_STOPPED: Retained host journal or other state; no activation",
                    b"WEB_RELEASE_STOPPED: Host still owns an engine worker; no activation",
                    b"WEB_RELEASE_STOPPED: Web base version changed; no activation",
                    b"WEB_RELEASE_STOPPED: Web base manifest changed; no activation",
                    b"WEB_RELEASE_STOPPED: Native base image changed; no activation")
        if (error.stderr or b"").strip() in expected:
            return False
        raise
    sys.stderr.buffer.write(output)
    if components in ("native", "both"):
        require(b"NATIVE_FORGE_ROLLOUT_PASS " in output or b"NATIVE_FORGE_ALREADY_ACTIVE " in output,
                "Native activation did not report success")
    require(b"WEB_ONLY_ROLLOUT_PASS " in output or b"ALREADY_ACTIVE " in output,
            "Web activation did not report success")
    return True


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def recover_forge(root):
    # The remote journal is the authoritative recovery preimage. Call its
    # recovery mode before requiring a healthy web or complete native inventory.
    output = remote("python3", "-B", "-", "--recover",
                    input=ACTIVATOR.read_bytes(), timeout=1200).decode().strip()
    require(output in {"RELEASE_RECOVERY none", "RELEASE_RECOVERY completed-native",
                       "RELEASE_RECOVERY rolled-back-native", "RELEASE_RECOVERY completed-web",
                       "RELEASE_RECOVERY rolled-back-web"}, "Unknown remote recovery outcome")
    outcome = output.split()[-1]
    attempts = sorted((root / "forge-candidates").glob("*/activation-attempt.json"))
    require(len(attempts) <= 1, "Multiple unresolved local activation attempts")
    if attempts:
        attempt = attempts[0]
        require(attempt.is_file() and not attempt.is_symlink() and
                attempt.parent.resolve() == attempt.parent,
                "Invalid pending activation record")
        record = json.loads(attempt.read_bytes())
        tool = forge_tool()
        live = tool["live_snapshot"](remote)
        relay = relay_identity(root / "release-source", tool)
        require(relay["imageId"] == record["relayImage"], "Recovery relay changed")
        require(remote("sudo", "-n", "docker", "inspect", "--format", "{{.State.Running}}",
                       "manabrew-commonserver-frontdoor").strip() == b"true",
                "Recovery ingress is not running")
        health = json.loads(remote("curl", "--fail", "--silent", "--show-error",
                                  "http://127.0.0.1:19444/health"))
        require(health["status"] == "ok" and health["rooms"] == 4,
                "Recovery lobby not healthy")
        current_web = (live["webVersion"], live["webManifestSha256"])
        target_web = (record["targetWebVersion"], record["targetWebManifest"])
        base_web = (record["baseWebVersion"], record["baseWebManifest"])
        current_native = {name: n["imageId"] for name, n in live["nativeNodes"].items()}
        base_native = record.get("baseNativeNodes")
        if base_native is not None:
            base_ok = current_native == base_native
        else:
            base_ok = set(current_native.values()) == set(record["baseNativeImages"])
        if record["components"] in ("native", "both"):
            native_ok = set(current_native.values()) == {record["targetNativeImage"]}
        else:
            native_ok = base_ok
        require(current_web in (base_web, target_web) and (base_ok or native_ok),
                "Recovery live state matches neither admitted base nor target")
        complete = current_web == target_web and native_ok
        # A failed target remains blocked on the same immutable candidate.
        # A different relevant build is eligible on a later tick; never repeat
        # an unchanged failed deployment automatically.
        name = "activation-recovered.json" if complete else "activation-failed.json"
        destination = attempt.with_name(name)
        require(not destination.exists() and not destination.is_symlink(),
                "Previous terminal activation evidence already exists")
        attempt.rename(destination)
        sync_directory(attempt.parent)
        return {"status": "recovered", "remote": outcome,
                "activation": "verified" if complete else "rolled-back-or-partial",
                "candidate": str(attempt.parent)}
    return {"status": "recovered", "remote": outcome} if outcome != "none" else None


def require_resolved_activations(root):
    # A newer candidate must not bypass an unresolved older remote switch.
    for attempt in (root / "forge-candidates").glob("*/activation-attempt.json"):
        if attempt.exists() or attempt.is_symlink():
            raise RuntimeError("Previous activation unresolved; inspect actual live state before retry: "
                               + attempt.parent.name)


def deliver_forge(root, source, revision, prepared):
    require_resolved_activations(root)
    tool = forge_tool()
    live = tool["live_snapshot"](remote)
    plan = tool["plan_live"](source, revision, live)
    components = plan["components"]
    if components != prepared["components"]:
        return {**prepared, "status": "deferred", "reason": "live component plan changed"}
    relay = relay_identity(source, tool)
    if not routine_compatible(source, revision, relay, tool, plan):
        return {**prepared, "status": "deferred", "reason": "relay compatibility review required"}
    candidate = Path(prepared["candidate"])
    require(candidate.parent == root / "forge-candidates" and candidate.is_dir()
            and not candidate.is_symlink(), "Invalid prepared candidate path")
    attempt = candidate / "activation-attempt.json"
    failure = candidate / "activation-failed.json"
    if failure.exists() or failure.is_symlink():
        return {**prepared, "status": "deferred",
                "reason": "previous activation failed; inspect cause before retry"}
    result = json.loads((candidate / "prepared.json").read_bytes())
    binding = {**plan, "sourceCommit": prepared["candidateSourceCommit"],
               "sourceTree": prepared["candidateSourceTree"]}
    verify_prepared_forge(candidate, result, binding, tool)
    if components in ("native", "both"):
        bases = {n["imageId"] for n in live["nativeNodes"].values()} - {result["nativeImageId"]}
        require(len(bases) <= 1, "Ambiguous mixed native base")
    _, hashes = snapshot(source)
    version, digest = live["webVersion"], live["webManifestSha256"]
    if components in ("web", "both"):
        stage, version, digest = prepare_forge_web(candidate, result, live, hashes)
        web_qualification(stage, version, digest, candidate, result, hashes)
        payload = (stage / "dist/personal-decks.json").read_bytes()
    else:
        payload = live_payload(live, "personal-decks.json")
    if components in ("native", "both"):
        native_qualification(candidate, result, relay, tool, payload)
        stage_native(result, tool)
    if components in ("web", "both"):
        stage_forge_web(stage, version, digest)
    if busy_hint():
        return {**prepared, "status": "deferred", "reason": "connected seats"}
    current, _ = refresh_release_source(source)
    if current != revision:
        return {**prepared, "status": "deferred", "reason": "Main changed"}
    if tool["live_snapshot"](remote) != live or relay_identity(source, tool) != relay:
        return {**prepared, "status": "deferred", "reason": "live base changed"}
    # Retain this artifact-local in-flight marker on error or interruption.
    # A later tick may not blindly repeat an unresolved rollout.
    with attempt.open("x") as stream:
        json.dump({"sourceCommit": result["sourceCommit"], "components": components,
                   "baseWebVersion": live["webVersion"], "baseWebManifest": live["webManifestSha256"],
                   "baseNativeImages": sorted({n["imageId"] for n in live["nativeNodes"].values()}),
                   "baseNativeNodes": {name: n["imageId"] for name, n in live["nativeNodes"].items()},
                   "relayImage": relay["imageId"], "targetWebVersion": version,
                   "targetWebManifest": digest, "targetNativeImage": result.get("nativeImageId")},
                  stream, sort_keys=True)
        stream.write(chr(10))
        stream.flush()
        os.fsync(stream.fileno())
    sync_directory(attempt.parent)
    if not activate_prepared(components, result, live, relay, version, digest):
        # Only the activator's explicit idle/base refusals are deferrals.
        observed = tool["live_snapshot"](remote)
        require(relay_identity(source, tool) == relay, "Relay changed during deferral")
        allowed = {n["imageId"] for n in live["nativeNodes"].values()}
        if components in ("native", "both"):
            allowed.add(result["nativeImageId"])
        require(all(n["imageId"] in allowed for n in observed["nativeNodes"].values()),
                "Unexpected native state after activation refusal")
        require(observed["webVersion"] in (live["webVersion"], version),
                "Unexpected web state after activation refusal")
        attempt.unlink()
        sync_directory(attempt.parent)
        return {**prepared, "status": "deferred", "reason": "remote activation refused"}
    published = tool["live_snapshot"](remote)
    require(published["webVersion"] == version and published["webManifestSha256"] == digest,
            "Activated web identity differs from qualified release")
    if components in ("native", "both"):
        require(all(n["imageId"] == result["nativeImageId"] for n in published["nativeNodes"].values()),
                "Activated native identity differs from qualified image")
    else:
        require(published["nativeNodes"] == live["nativeNodes"],
                "Unrelated native nodes changed")
    require(relay_identity(source, tool) == relay, "Relay changed during activation")
    attempt.unlink()
    sync_directory(attempt.parent)
    return {**prepared, "status": "activated", "activation": "verified",
            "webVersion": version, "webManifestSha256": digest,
            "nativeImageIds": sorted({n["imageId"] for n in published["nativeNodes"].values()})}


def reconcile_release(root, apply=False, *, activate_forge=False):
    # One timer, one source checkout and one serial run. The old deck-only
    # path remains supported while the reviewed full-source mode is installed.
    if apply and activate_forge:
        require_resolved_activations(root)
    source = root / "release-source"
    decks = reconcile(root, apply, source=source, refresh=refresh_release_source)
    revision = command(["git", "-C", str(source), "rev-parse", "HEAD"]).decode().strip()
    # Do not let an unfinished Forge rollout suppress existing deck updates.
    forge = (prepare_forge_candidate(root, source, revision, apply, routine_only=True)
             if apply and activate_forge else
             prepare_forge_candidate(root, source, revision, apply))
    if apply and activate_forge and forge["status"] == "prepared":
        forge = deliver_forge(root, source, revision, forge)
    return {"decks": decks, "forge": forge}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state-dir", type=Path,
                        default=Path.home() / ".cache/manabrew-deck-reconcile")
    parser.add_argument("--apply", action="store_true",
                        help="build, qualify and use the existing guarded web activation path")
    parser.add_argument("--prepare-forge", action="store_true",
                        help="also prepare changed Forge engine candidates; no engine activation")
    parser.add_argument("--activate-forge", action="store_true",
                        help="qualify, stage and activate routine Forge changes using the existing lock")
    args = parser.parse_args()
    if args.activate_forge and not (args.prepare_forge and args.apply):
        parser.error("--activate-forge requires --prepare-forge and --apply")
    root = args.state_dir.expanduser()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    require(root.is_dir() and not root.is_symlink(), "Invalid dedicated reconciliation state directory")
    root = root.resolve()
    # Protect only this private source checkout and temporary build workspace.
    # Commonserver release serialization remains in activate-web-release.py.
    with (root / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        recovered = recover_forge(root) if args.apply else None
        if recovered is not None:
            print(json.dumps({"forge": recovered}), flush=True)
            return
        result = (reconcile_release(root, args.apply, activate_forge=args.activate_forge)
                  if args.prepare_forge
                  else reconcile(root, args.apply))
        print(json.dumps(result), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit(f"DECK_RECONCILE_STOPPED: {error}")
