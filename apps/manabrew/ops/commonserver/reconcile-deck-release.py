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
        require(tool["verify_native_image"]("podman", result["nativeImageId"],
                plan["sourceCommit"], plan["sourceTree"]) == result["nativeImageId"],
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
    for candidate in sorted(candidates.glob("*-" + components)):
        match = re.fullmatch(r"([a-f0-9]{40})-" + components, candidate.name)
        if not match:
            continue
        commit = match[1]
        try:
            paths = tool["changes_since"](source, commit, plan["sourceCommit"])
            _, tree = tool["identity"](source, commit)
        except (ValueError, subprocess.CalledProcessError):
            # Unknown or non-ancestor provenance never authorizes reuse.
            continue
        if any(relevant & tool["impact"](path) for path in paths):
            continue
        return candidate, {**plan, "sourceCommit": commit, "sourceTree": tree}
    return exact, plan


def prepare_forge_candidate(root, source, revision, apply=False):
    tool = forge_tool()
    plan = tool["plan_live"](source, revision, tool["live_snapshot"](remote))
    components = plan["components"]
    summary = {"status": "unchanged" if components == "none" else "planned",
               "components": components, "sourceCommit": plan["sourceCommit"],
               "sourceTree": plan["sourceTree"],
               "relayCompatibilityReview": plan["relayCompatibilityReview"]}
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
    result = tool["prepare"](source, candidate, revision, components, "podman")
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
    prefix = "FORGE_PERSONAL_START_MATRIX "
    summaries = [json.loads(line[len(prefix):]) for line in output.splitlines()
                 if line.startswith(prefix)]
    require(len(summaries) == 1, "Missing or duplicate Forge matrix summary")
    data = summaries[0]
    require(data["manifest"] == version and data["deckRevision"] == revision
            and data["tested"] == data["passed"] == count
            and not data["failed"] and not data["pageErrors"],
            "Forge matrix did not qualify the exact full deck candidate")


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


def reconcile_release(root, apply=False):
    # One timer, one source checkout and one serial run. The old deck-only
    # path remains supported while the reviewed full-source mode is installed.
    source = root / "release-source"
    decks = reconcile(root, apply, source=source, refresh=refresh_release_source)
    revision = command(["git", "-C", str(source), "rev-parse", "HEAD"]).decode().strip()
    # Do not let an unfinished Forge rollout suppress existing deck updates.
    forge = prepare_forge_candidate(root, source, revision, apply)
    return {"decks": decks, "forge": forge}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state-dir", type=Path,
                        default=Path.home() / ".cache/manabrew-deck-reconcile")
    parser.add_argument("--apply", action="store_true",
                        help="build, qualify and use the existing guarded web activation path")
    parser.add_argument("--prepare-forge", action="store_true",
                        help="also prepare changed Forge engine candidates; no engine activation")
    args = parser.parse_args()
    root = args.state_dir.expanduser()
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    require(root.is_dir() and not root.is_symlink(), "Invalid dedicated reconciliation state directory")
    root = root.resolve()
    # Protect only this private source checkout and temporary build workspace.
    # Commonserver release serialization remains in activate-web-release.py.
    with (root / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = (reconcile_release(root, args.apply) if args.prepare_forge
                  else reconcile(root, args.apply))
        print(json.dumps(result), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit(f"DECK_RECONCILE_STOPPED: {error}")
