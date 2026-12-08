import importlib.util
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
assert "MANABREW_FORGE_WEBIMAGE_DIR" not in os.environ
assert "MANABREW_FORGE_AI_PATCH" not in os.environ
assert "HARNESS_JAR" not in os.environ
assert os.environ["APP_BUILD_TARGET"] == "commonserver-pwa"
wasm = Path("packages/forge-wasm/forgeharness.js.wasm")
wasm.parent.mkdir(parents=True)
wasm.write_bytes(os.environ["APP_BUILD_COMMIT"].encode())
dist = Path("dist")
dist.mkdir()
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

    def prepare(self, name, components="both", revision="HEAD"):
        with patch.dict(os.environ, self.env):
            return module.prepare(self.source, self.root / name, revision,
                                  components, str(self.container))

    def test_both_are_bound_to_same_commit_and_source_is_unchanged(self):
        result = self.prepare("both")
        self.assertEqual(result["status"], "built")
        self.assertEqual(result["sourceCommit"], self.commit)
        self.assertEqual(result["nativeImageId"], "sha256:" + "a" * 64)
        self.assertEqual(result["webVersion"], "fixture")
        self.assertEqual(len(result["forgeWebImageSha256"]), 64)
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

    def test_refuses_unpinned_revision_and_inside_source_output(self):
        with self.assertRaises(ValueError):
            self.prepare("wrong", revision="main")
        with self.assertRaises(ValueError):
            module.prepare(self.source, self.source / "candidate", "HEAD",
                           "web", str(self.container))


if __name__ == "__main__":
    unittest.main()
