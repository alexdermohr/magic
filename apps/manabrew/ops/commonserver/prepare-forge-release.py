#!/usr/bin/env python3
"""Build a source-bound Forge release candidate without changing live services."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[4]
HEX = re.compile(r"[0-9a-f]{40}")
IMAGE = re.compile(r"(?:sha256:)?([0-9a-f]{64})")


def run(argv, *, cwd=None, env=None, capture=False):
    return subprocess.run(argv, cwd=cwd, env=env, check=True,
                          stdout=subprocess.PIPE if capture else sys.stderr,
                          text=True).stdout


def git(source, *args):
    return run(["git", "-C", str(source), *args], capture=True).strip()


def identity(source, revision):
    if Path(git(source, "rev-parse", "--show-toplevel")).resolve() != source:
        raise ValueError("Source must be the repository root")
    if revision != "HEAD" and not HEX.fullmatch(revision):
        raise ValueError("Use HEAD or an exact full source commit")
    commit = git(source, "rev-parse", "--verify", revision + "^{commit}")
    if not HEX.fullmatch(commit):
        raise ValueError("Invalid source commit")
    return commit, git(source, "rev-parse", commit + "^{tree}")


APP = "apps/manabrew/"
SHARED_PUBLIC = "public/preset_decks/"
NATIVE_NODE = "manabrew-rs/crates/self-hosted-node/"
TOOL_FILES = {
    "ops/commonserver/prepare-forge-release.py",
    "ops/commonserver/test_prepare_forge_release.py",
}


def changes_since(source, baseline, target):
    if not HEX.fullmatch(baseline):
        raise ValueError("Baseline must be an exact deployed commit")
    base, _ = identity(source, baseline)
    if base != target and subprocess.run(
            ["git", "-C", str(source), "merge-base", "--is-ancestor", base, target],
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE).returncode:
        raise ValueError("Baseline is not a verified ancestor of target")
    raw = subprocess.check_output(
        ["git", "-C", str(source), "diff", "--no-renames", "--name-only",
         "-z", base, target, "--"])
    return sorted(os.fsdecode(path) for path in raw.split(bytes([0])) if path)


def impact(path):
    if path.startswith("decks/"):
        return {"decks"}
    if path.startswith("docs/") or path in ("README.md", "CONTRIBUTING.md"):
        return set()
    if path.startswith(APP):
        rel = path[len(APP):]
        if rel in TOOL_FILES or rel.startswith("scripts/engine-bench/"):
            return set()
        # The native Dockerfile copies public/preset_decks; generated protocol
        # input is used to compile Java prompts. Neither is UI-only.
        if (rel.startswith("src/") and not rel.startswith("src/protocol/")) or (
                rel.startswith("public/") and not rel.startswith(SHARED_PUBLIC)):
            return {"web", "relay-review"}
        if rel.startswith(NATIVE_NODE + "src/") or rel == NATIVE_NODE + "Dockerfile":
            return {"native", "relay-review"}
        if rel.startswith(("patches/forge-", "forge/")):
            return {"native", "web", "webimage"}
    # Unknown/shared inputs must never silently select stale artifacts.
    return {"native", "web", "webimage", "relay-review"}


def source_plan(source, baseline, revision, native_baseline=None):
    target, tree = identity(source, revision)
    native_baseline = native_baseline or baseline
    web_changes = changes_since(source, baseline, target)
    native_changes = (web_changes if native_baseline == baseline else
                      changes_since(source, native_baseline, target))
    web_impact = set().union(*(impact(path) for path in web_changes))
    native_impact = set().union(*(impact(path) for path in native_changes))
    components = {component for component, effects in (
        ("web", web_impact), ("native", native_impact)) if component in effects}
    selection = ("both" if len(components) == 2 else
                 next(iter(components)) if components else "none")
    deck_changes = "decks" in web_impact
    return {"baseline": baseline, "nativeBaseline": native_baseline,
            "sourceCommit": target, "sourceTree": tree,
            "changedPaths": sorted(set(web_changes) | set(native_changes)),
            "components": selection,
            "deckChanges": deck_changes, "deckOnly": deck_changes and not components,
            "webImageSourceChanged": "webimage" in web_impact,
            "relayCompatibilityReview": bool(components and
                "relay-review" in (web_impact | native_impact))}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def image_id(value):
    match = IMAGE.fullmatch(value.strip())
    if not match:
        raise ValueError("Invalid native image identity")
    return "sha256:" + match.group(1)


def reusable_webimage(source, candidate, revision, expected_info_sha):
    app = candidate.resolve(strict=True) / "source/apps/manabrew"
    dist = app / "dist"
    info_path = dist / "forge-build-info.json"
    manifest = json.loads((dist / "offline-assets.json").read_bytes())
    if (not re.fullmatch(r"[a-f0-9]{64}", expected_info_sha or "")
            or sha(info_path) != expected_info_sha):
        raise ValueError("Cached Forge metadata differs from verified release identity")
    info = json.loads(info_path.read_bytes())
    entries = [entry for entry in manifest["files"]
               if entry["url"] == "/forge-build-info.json"]
    if (len(entries) != 1 or entries[0]["sha256"] != sha(info_path)
            or entries[0]["bytes"] != info_path.stat().st_size):
        raise ValueError("Previous Forge metadata is not bound to its manifest")
    commit = info["forgeWebImageSourceCommit"]
    tree = info["forgeWebImageSourceTree"]
    if not HEX.fullmatch(commit) or identity(source, commit) != (commit, tree):
        raise ValueError("Previous Forge source identity cannot be verified")
    target, _ = identity(source, revision)
    if any("webimage" in impact(path) for path in changes_since(source, commit, target)):
        return None
    raw = app / "packages/forge-wasm"
    wasm = raw / "forgeharness.js.wasm"
    if (sha(wasm) != info["forgeWebImageSha256"] or
            sha(raw / "forgeharness.js") != info["forgeWebImageJsSha256"]):
        raise ValueError("Cached Forge WebImage bytes differ from metadata")
    matches = [entry for entry in manifest["files"]
               if entry["sha256"] == info["forgeWebImageSha256"]
               and entry["url"].endswith(".wasm")]
    if not matches:
        raise ValueError("Cached Forge WebImage is absent from previous inventory")
    for entry in matches:
        asset = (dist / entry["url"].lstrip("/")).resolve(strict=True)
        if (not asset.is_relative_to(dist.resolve()) or sha(asset) != sha(wasm)
                or asset.stat().st_size != entry["bytes"]):
            raise ValueError("Previous manifest does not describe the actual WebImage")
    return raw, commit, tree, info["forgeWebImageSha256"], info["forgeWebImageJsSha256"]


def prepare(source, output, revision, components, container, reuse_webimage=None,
            reuse_info_sha=None):
    source = source.resolve(strict=True)
    if bool(reuse_webimage) != bool(reuse_info_sha):
        raise ValueError("WebImage reuse requires both a candidate and verified metadata hash")
    commit, tree = identity(source, revision)
    output = output.resolve()
    if output.is_relative_to(source):
        raise ValueError("Use a new candidate directory outside the source checkout")
    output.mkdir()
    checkout = output / "source"
    run(["git", "clone", "--local", "--no-checkout", "--", str(source), str(checkout)])
    run(["git", "-C", str(checkout), "checkout", "--detach", commit])
    if identity(checkout, "HEAD") != (commit, tree) or git(checkout, "status", "--porcelain"):
        raise ValueError("Candidate checkout differs from the exact committed source")
    app = checkout / "apps" / "manabrew"
    result = {"sourceCommit": commit, "sourceTree": tree, "candidate": str(output)}
    env = os.environ.copy()
    # Do not silently import an unbound engine or diagnostic AI overlay.
    for name in ("MANABREW_FORGE_WEBIMAGE_DIR", "MANABREW_FORGE_AI_PATCH", "HARNESS_JAR"):
        env.pop(name, None)
    env.update(APP_BUILD_COMMIT=commit, APP_BUILD_TARGET="commonserver-pwa",
               VITE_SCRYFALL_ASSET_BASE="/", VITE_COLLECTION_SCANNER_PACK="0")
    run([str(app / "scripts/bootstrap-forge.sh")], cwd=app, env=env)

    # Build native before browser-generated files enter the Docker context.
    if components in ("both", "native"):
        iidfile = output / "native-image.id"
        label = "org.opencontainers.image.revision"
        run([container, "build", "--iidfile", str(iidfile),
             "--label", label + "=" + commit,
             "--tag", "localhost/manabrew-forge-candidate:" + commit,
             "--file", str(app / "manabrew-rs/crates/self-hosted-node/Dockerfile"),
             str(app)], cwd=app, env=env)
        iid = image_id(iidfile.read_text())
        images = json.loads(run([container, "image", "inspect", iid],
                               cwd=app, env=env, capture=True))
        if (len(images) != 1 or image_id(images[0]["Id"]) != iid
                or images[0]["Config"]["Labels"].get(label) != commit):
            raise ValueError("Native image does not identify the committed source")
        result["nativeImageId"] = iid

    if components in ("both", "web"):
        prior = (reusable_webimage(source, reuse_webimage, commit, reuse_info_sha)
                 if reuse_webimage else None)
        engine_commit, engine_tree = commit, tree
        if prior:
            raw, engine_commit, engine_tree, expected_wasm, expected_js = prior
            env["MANABREW_FORGE_WEBIMAGE_DIR"] = str(raw)
        run([str(app / "scripts/build-ipad-offline.sh")], cwd=app, env=env)
        dist = app / "dist"
        manifest_path = dist / "offline-assets.json"
        wasm = app / "packages/forge-wasm/forgeharness.js.wasm"
        wasm_sha = sha(wasm)
        js_sha = sha(wasm.with_suffix(""))
        if prior and (wasm_sha != expected_wasm or js_sha != expected_js):
            raise ValueError("PWA builder did not use the verified WebImage")
        build_info = dist / "forge-build-info.json"
        if build_info.exists():
            raise ValueError("Unexpected preexisting Forge build metadata")
        build_info.write_text(json.dumps({
            "sourceCommit": commit, "sourceTree": tree,
            "forgeWebImageSha256": wasm_sha, "forgeWebImageJsSha256": js_sha,
            "forgeWebImageSourceCommit": engine_commit,
            "forgeWebImageSourceTree": engine_tree,
        }, sort_keys=True) + "\n")
        run(["node", str(app / "scripts/generate-offline-assets.mjs"), str(dist)],
            cwd=app, env=env)
        manifest = json.loads(manifest_path.read_bytes())
        info_entries = [entry for entry in manifest["files"]
                        if entry["url"] == "/forge-build-info.json"]
        if (len(info_entries) != 1 or info_entries[0]["sha256"] != sha(build_info)
                or info_entries[0]["bytes"] != build_info.stat().st_size):
            raise ValueError("Forge build metadata is not bound to the offline manifest")
        wasm_entries = [entry for entry in manifest["files"]
                        if entry["sha256"] == wasm_sha and entry["url"].endswith(".wasm")]
        if not wasm_entries:
            raise ValueError("Built Forge WebImage is missing from the offline manifest")
        for entry in wasm_entries:
            asset = (dist / entry["url"].lstrip("/")).resolve(strict=True)
            if (not asset.is_relative_to(dist.resolve()) or sha(asset) != wasm_sha
                    or asset.stat().st_size != entry["bytes"]):
                raise ValueError("Offline Forge WebImage does not match the compiled artifact")
        result.update(webDist=str(dist), webVersion=manifest["version"],
                      webManifestSha256=sha(manifest_path), forgeWebImageSha256=wasm_sha,
                      forgeWebImageSourceCommit=engine_commit, forgeWebImageJsSha256=js_sha,
                      webBuildInfoSha256=sha(build_info), forgeWebImageReused=bool(prior))

    if identity(checkout, "HEAD") != (commit, tree):
        raise ValueError("Candidate source identity changed during build")
    result["status"] = "built"
    # This is a build output, not an activation receipt. Existing release tests,
    # runtime configuration staging and the guarded activator still apply.
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT)
    parser.add_argument("--revision", default="HEAD")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--components", choices=("both", "native", "web", "auto"))
    parser.add_argument("--compare", help="Exact deployed web/common source commit")
    parser.add_argument("--native-from", help="Exact native source if different from web")
    parser.add_argument("--reuse-webimage-from", type=Path,
                        help="Previously built, manifest-bound candidate directory")
    parser.add_argument("--reuse-info-sha256",
                        help="Verified forge-build-info.json hash from the previous release")
    parser.add_argument("--container", choices=("podman", "docker"), default="podman")
    parser.add_argument("--build", action="store_true", help="Build, but do not deploy")
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    if bool(args.reuse_webimage_from) != bool(args.reuse_info_sha256):
        parser.error("WebImage reuse requires both --reuse-webimage-from and --reuse-info-sha256")
    if args.native_from and not args.compare:
        parser.error("--native-from requires --compare")
    if args.compare:
        if args.components not in (None, "auto"):
            parser.error("--compare selects components automatically")
        plan = source_plan(source, args.compare, args.revision, args.native_from)
        if not args.build or plan["components"] == "none":
            print(json.dumps({"status": "no-engine-build" if args.build else "planned",
                              **plan}, sort_keys=True))
            return
        components = plan["components"]
        revision = plan["sourceCommit"]
    else:
        if args.components == "auto":
            parser.error("automatic selection requires --compare")
        plan = None
        components = args.components or "both"
        revision = args.revision
    if args.build:
        if args.output is None:
            parser.error("--build requires a new --output directory")
        result = prepare(source, args.output, revision, components, args.container,
                         args.reuse_webimage_from, args.reuse_info_sha256)
        if plan is not None:
            result["plan"] = plan
    else:
        commit, tree = identity(source, revision)
        result = {"status": "check-only", "sourceCommit": commit, "sourceTree": tree,
                  "components": components}
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
