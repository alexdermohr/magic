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


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def image_id(value):
    match = IMAGE.fullmatch(value.strip())
    if not match:
        raise ValueError("Invalid native image identity")
    return "sha256:" + match.group(1)


def prepare(source, output, revision, components, container):
    source = source.resolve(strict=True)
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
        run([str(app / "scripts/build-ipad-offline.sh")], cwd=app, env=env)
        dist = app / "dist"
        manifest_path = dist / "offline-assets.json"
        manifest = json.loads(manifest_path.read_bytes())
        wasm = app / "packages/forge-wasm/forgeharness.js.wasm"
        wasm_sha = sha(wasm)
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
                      webManifestSha256=sha(manifest_path), forgeWebImageSha256=wasm_sha)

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
    parser.add_argument("--components", choices=("both", "native", "web"), default="both")
    parser.add_argument("--container", choices=("podman", "docker"), default="podman")
    parser.add_argument("--build", action="store_true", help="Build, but do not deploy")
    args = parser.parse_args()
    if args.build:
        if args.output is None:
            parser.error("--build requires a new --output directory")
        result = prepare(args.source, args.output, args.revision, args.components, args.container)
    else:
        commit, tree = identity(args.source.resolve(strict=True), args.revision)
        result = {"status": "check-only", "sourceCommit": commit, "sourceTree": tree,
                  "components": args.components}
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
