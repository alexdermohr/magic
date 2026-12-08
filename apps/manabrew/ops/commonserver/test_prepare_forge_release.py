import importlib.util
import json
import shutil
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "prepare_forge_release", Path(__file__).with_name("prepare-forge-release.py"))
module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(module)


class PrepareForgeReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        self.source.mkdir()
        self.app = self.source / "apps/manabrew"
        scripts = self.app / "scripts"
        scripts.mkdir(parents=True)
        dockerfile = self.app / "manabrew-rs/crates/self-hosted-node/Dockerfile"
        dockerfile.parent.mkdir(parents=True)
        dockerfile.write_text("FROM scratch\n")
        self.executable(scripts / "bootstrap-forge.sh", "#!/bin/sh\nexit 0\n")
        self.executable(scripts / "build-ipad-offline.sh", """#!/usr/bin/env python3
import hashlib, json, os
from pathlib import Path
assert "MANABREW_FORGE_AI_PATCH" not in os.environ
assert "HARNESS_JAR" not in os.environ
assert os.environ["APP_BUILD_TARGET"] == "commonserver-pwa"
wasm = Path("packages/forge-wasm/forgeharness.js.wasm")
wasm.parent.mkdir(parents=True)
if "MANABREW_FORGE_WEBIMAGE_DIR" in os.environ:
    root = Path(os.environ["MANABREW_FORGE_WEBIMAGE_DIR"])
    wasm.write_bytes((root / wasm.name).read_bytes())
    wasm.with_suffix("").write_bytes((root / wasm.with_suffix("").name).read_bytes())
else:
    wasm.write_bytes(os.environ["APP_BUILD_COMMIT"].encode())
    wasm.with_suffix("").write_text("fixture JS")
dist = Path("dist")
dist.mkdir()
for name in ("index.html", "config.js", "offline-sw.js", "offline-setup.html", "manifest.webmanifest"):
    (dist / name).write_text("fixture")
(dist / "forge.wasm").write_bytes(wasm.read_bytes())
if os.environ.get("CORRUPT_WEB"):
    (dist / "forge.wasm").write_bytes(b"wrong")
(dist / "offline-assets.json").write_text(json.dumps({
    "version": "fixture",
    "files": [{"url": "/forge.wasm", "sha256": hashlib.sha256(wasm.read_bytes()).hexdigest(),
               "bytes": wasm.stat().st_size}]
}))
if os.environ.get("FAIL_WEB"):
    raise SystemExit(4)
""")
        shutil.copyfile(Path(__file__).resolve().parents[2] /
                        "scripts/generate-offline-assets.mjs",
                        scripts / "generate-offline-assets.mjs")
        self.container = self.root / "fake-container"
        self.executable(self.container, """#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
args = sys.argv[1:]
state = Path(os.environ["FAKE_NATIVE_STATE"])
iid = "sha256:" + "a" * 64
if args[0] == "build":
    assert not Path("dist").exists()
    k, v = args[args.index("--label") + 1].split("=", 1)
    Path(args[args.index("--iidfile") + 1]).write_text(iid)
    if os.environ.get("WRONG_NATIVE_REVISION"):
        v = "0" * 40
    state.write_text(json.dumps([{"Id": iid, "Config": {"Labels": {k: v}}}]))
elif args[:2] == ["image", "inspect"]:
    assert args[2] == iid
    print(state.read_text())
else:
    raise SystemExit(2)
""")
        self.git("init", "-q")
        self.git("add", ".")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "fixture")
        self.commit = self.git("rev-parse", "HEAD")
        self.env = {"FAKE_NATIVE_STATE": str(self.root / "native.json"),
                    "MANABREW_FORGE_WEBIMAGE_DIR": "/unbound-engine",
                    "MANABREW_FORGE_AI_PATCH": "experimental",
                    "HARNESS_JAR": "/unbound-jar"}

    def executable(self, path, text):
        path.write_text(text)
        path.chmod(0o755)

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.source), *args],
                                       text=True).strip()

    def prepare(self, name, components="both", revision="HEAD", reuse=None, info_sha=None):
        with patch.dict(os.environ, self.env):
            return module.prepare(self.source, self.root / name, revision,
                                  components, str(self.container), reuse, info_sha)

    def test_both_are_bound_to_same_commit_and_source_is_unchanged(self):
        result = self.prepare("both")
        self.assertEqual(result["status"], "built")
        self.assertEqual(result["sourceCommit"], self.commit)
        self.assertEqual(result["nativeImageId"], "sha256:" + "a" * 64)
        self.assertRegex(result["webVersion"], r"^[a-f0-9]{20}$")
        self.assertEqual(len(result["forgeWebImageSha256"]), 64)
        dist = Path(result["webDist"])
        info = json.loads((dist / "forge-build-info.json").read_text())
        self.assertEqual(info["sourceCommit"], self.commit)
        self.assertEqual(info["forgeWebImageSha256"], result["forgeWebImageSha256"])
        self.assertTrue(any(e["url"] == "/forge-build-info.json" for e in
                            json.loads((dist / "offline-assets.json").read_text())["files"]))
        self.assertFalse((self.app / "dist").exists())
        self.assertEqual(self.git("status", "--porcelain"), "")

    def test_single_component_does_not_build_the_other(self):
        result = self.prepare("native", "native")
        self.assertNotIn("webDist", result)
        result = self.prepare("web", "web")
        self.assertNotIn("nativeImageId", result)
        self.assertFalse((self.root / "web/native-image.id").exists())

    def test_exact_commit_ignores_dirty_source_and_existing_output_is_not_replaced(self):
        (self.app / "scripts/build-ipad-offline.sh").write_text("dirty\n")
        result = self.prepare("exact", "web", self.commit)
        self.assertEqual(result["sourceCommit"], self.commit)
        with self.assertRaises(FileExistsError):
            self.prepare("exact", "web", self.commit)
        self.assertTrue((self.root / "exact/source/apps/manabrew/dist/forge.wasm").exists())

    def test_failed_web_build_does_not_report_success(self):
        self.env["FAIL_WEB"] = "1"
        with self.assertRaises(subprocess.CalledProcessError):
            self.prepare("failed", "web")

    def test_linked_source_worktree(self):
        linked = self.root / "linked"
        self.git("worktree", "add", "--detach", str(linked), self.commit)
        self.source = linked
        result = self.prepare("linked-build", "web")
        self.assertEqual(result["sourceCommit"], self.commit)

    def test_rejects_mismatched_native_revision(self):
        self.env["WRONG_NATIVE_REVISION"] = "1"
        with self.assertRaises(ValueError):
            self.prepare("wrong-native", "native")

    def test_rejects_mismatched_web_payload(self):
        self.env["CORRUPT_WEB"] = "1"
        with self.assertRaises(ValueError):
            self.prepare("wrong-web", "web")

    def commit_path(self, path, text="new"):
        target = self.source / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text)
        self.git("add", "--", path)
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "change")
        return self.git("rev-parse", "HEAD")

    def test_source_plan_no_change_docs_and_decks(self):
        plan = module.source_plan(self.source, self.commit, "HEAD")
        self.assertEqual(plan["components"], "none")
        self.commit_path("docs/manabrew/README.md")
        self.commit_path("decks/example/current.txt")
        plan = module.source_plan(self.source, self.commit, "HEAD")
        self.assertTrue(plan["deckOnly"])
        self.assertEqual(plan["components"], "none")

    def test_source_plan_web_and_native_only(self):
        web = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        self.assertEqual(module.source_plan(self.source, self.commit, web)["components"], "web")
        native = self.commit_path("apps/manabrew/manabrew-rs/crates/self-hosted-node/src/host.rs")
        self.assertEqual(module.source_plan(self.source, web, native)["components"], "native")
        self.assertEqual(module.source_plan(self.source, self.commit, native)["components"], "both")

    def test_source_plan_forge_patch_and_unknown_require_both(self):
        forge = self.commit_path("apps/manabrew/patches/forge-ai-test.patch")
        plan = module.source_plan(self.source, self.commit, forge)
        self.assertEqual(plan["components"], "both")
        self.assertFalse(plan["relayCompatibilityReview"])
        unknown = self.commit_path("apps/manabrew/new-build-input")
        plan = module.source_plan(self.source, forge, unknown)
        self.assertEqual(plan["components"], "both")
        self.assertTrue(plan["relayCompatibilityReview"])

    def test_source_plan_public_deck_and_protocol_are_shared(self):
        deck = self.commit_path("apps/manabrew/public/preset_decks/test.json")
        self.assertEqual(module.source_plan(self.source, self.commit, deck)["components"], "both")
        proto = self.commit_path("apps/manabrew/src/protocol/Example.ts")
        self.assertEqual(module.source_plan(self.source, deck, proto)["components"], "both")

    def test_source_plan_deletion_and_rename_not_ignored(self):
        base = self.commit_path("apps/manabrew/patches/forge-old.patch")
        (self.source / "docs").mkdir()
        self.git("mv", "apps/manabrew/patches/forge-old.patch", "docs/old.md")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "move")
        plan = module.source_plan(self.source, base, "HEAD")
        self.assertEqual(plan["components"], "both")
        self.assertIn("apps/manabrew/patches/forge-old.patch", plan["changedPaths"])

    def test_source_plan_refuses_backward_baseline(self):
        newer = self.commit_path("docs/new.md")
        with self.assertRaises(ValueError):
            module.source_plan(self.source, newer, self.commit)

    def test_independent_web_and_native_baselines(self):
        web = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/self-hosted-node/src/host.rs")
        self.assertEqual(module.source_plan(self.source, web, target, target)["components"], "none")
        self.assertEqual(module.source_plan(self.source, self.commit, target, target)["components"], "web")
        self.assertEqual(module.source_plan(self.source, target, target, web)["components"], "native")

    def test_verified_webimage_reuse_after_ui_edit(self):
        first = self.prepare("first", "web")
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        second = self.prepare("second", "web", target, self.root / "first",
                              first["webBuildInfoSha256"])
        self.assertTrue(second["forgeWebImageReused"])
        self.assertEqual(first["forgeWebImageSha256"], second["forgeWebImageSha256"])
        self.assertEqual(second["forgeWebImageSourceCommit"], self.commit)
        self.assertEqual(second["sourceCommit"], target)

    def test_shared_change_rebuilds_webimage_despite_cache(self):
        first = self.prepare("old", "web")
        target = self.commit_path("apps/manabrew/patches/forge-ai-test.patch")
        second = self.prepare("new", "web", target, self.root / "old",
                              first["webBuildInfoSha256"])
        self.assertFalse(second["forgeWebImageReused"])
        self.assertNotEqual(first["forgeWebImageSha256"], second["forgeWebImageSha256"])
        self.assertEqual(second["forgeWebImageSourceCommit"], target)

    def test_tampered_cached_webimage_is_rejected(self):
        first = self.prepare("old", "web")
        raw = self.root / "old/source/apps/manabrew/packages/forge-wasm/forgeharness.js"
        raw.write_text("changed")
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        with self.assertRaises(ValueError):
            self.prepare("new", "web", target, self.root / "old",
                         first["webBuildInfoSha256"])

    def test_tampered_cached_manifest_info_is_rejected(self):
        first = self.prepare("old", "web")
        info = self.root / "old/source/apps/manabrew/dist/forge-build-info.json"
        info.write_text(info.read_text() + " ")
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        with self.assertRaises(ValueError):
            self.prepare("new", "web", target, self.root / "old",
                         first["webBuildInfoSha256"])

    def test_reuse_requires_verified_external_identity(self):
        self.prepare("old", "web")
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        with self.assertRaises(ValueError):
            self.prepare("missing", "web", target, self.root / "old")
        with self.assertRaises(ValueError):
            self.prepare("wrong", "web", target, self.root / "old", "0" * 64)

    def test_tampered_cache_and_rewritten_manifest_cannot_rebind_identity(self):
        first = self.prepare("old", "web")
        app = self.root / "old/source/apps/manabrew"
        info = app / "dist/forge-build-info.json"
        data = json.loads(info.read_text())
        js = app / "packages/forge-wasm/forgeharness.js"
        js.write_text("changed")
        data["forgeWebImageJsSha256"] = module.sha(js)
        info.write_text(json.dumps(data))
        subprocess.run(["node", str(app / "scripts/generate-offline-assets.mjs"),
                        str(app / "dist")], check=True, stdout=subprocess.DEVNULL)
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        with self.assertRaises(ValueError):
            self.prepare("new", "web", target, self.root / "old",
                         first["webBuildInfoSha256"])

    def test_refuses_unpinned_revision_and_inside_source_output(self):
        with self.assertRaises(ValueError):
            self.prepare("wrong", revision="main")
        with self.assertRaises(ValueError):
            module.prepare(self.source, self.source / "candidate", "HEAD",
                           "web", str(self.container))


if __name__ == "__main__":
    unittest.main()
