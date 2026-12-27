import hashlib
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
    labels = dict(args[i + 1].split("=", 1) for i, v in enumerate(args) if v == "--label")
    Path(args[args.index("--iidfile") + 1]).write_text(iid)
    if os.environ.get("WRONG_NATIVE_REVISION"):
        labels["org.opencontainers.image.revision"] = "0" * 40
    if os.environ.get("WRONG_NATIVE_TREE"):
        labels["net.commonthing.magic.source-tree"] = "0" * 40
    state.write_text(json.dumps([{"Id": iid, "Config": {"Labels": labels,
        "Entrypoint": ["manabrew-server" if os.environ.get("WRONG_NATIVE_ROLE") else "self-hosted-node"],
        "Env": ["SELF_HOSTED_NODE_ENGINE_BACKEND=forge"]}}]))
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

    def prepare(self, name, components="both", revision="HEAD", reuse=None, info_sha=None,
                reuse_native=None):
        with patch.dict(os.environ, self.env):
            return module.prepare(self.source, self.root / name, revision,
                                  components, str(self.container), reuse, info_sha,
                                  reuse_native)

    def dependency_fixture(self, extra=""):
        (self.app / "package.json").write_text("{}\n")
        (self.app / "yarn.lock").write_text("# fixture lock\n")
        script = self.app / "scripts/build-ipad-offline.sh"
        script.write_text(script.read_text().replace(
            'wasm = Path("packages/forge-wasm/forgeharness.js.wasm")',
            'Path("node_modules").mkdir(exist_ok=True)\n'
            'Path("node_modules/installed").write_text("dependency")\n'
            + extra + '\n'
            'wasm = Path("packages/forge-wasm/forgeharness.js.wasm")'))
        self.git("add", "apps/manabrew/package.json", "apps/manabrew/yarn.lock",
                 "apps/manabrew/scripts/build-ipad-offline.sh")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "dependency fixture")
        self.commit = self.git("rev-parse", "HEAD")

    def test_completed_candidate_marks_only_fresh_dependencies(self):
        self.dependency_fixture()
        result = self.prepare("tagged", "both")
        app = self.root / "tagged/source/apps/manabrew"
        cache = app / "node_modules"
        self.assertEqual((cache / "CACHEDIR.TAG").read_bytes(),
                         b"Signature: 8a477f597d28d172789f06886806bc55\n")
        self.assertEqual((cache / "installed").read_text(), "dependency")
        self.assertEqual(hashlib.sha256((app / "dist/offline-assets.json").read_bytes()).hexdigest(),
                         result["webManifestSha256"])
        self.assertTrue((app / "yarn.lock").is_file())
        self.assertFalse((app / "CACHEDIR.TAG").exists())
        self.assertFalse((app / "dist/CACHEDIR.TAG").exists())
        self.assertFalse((self.root / "tagged/CACHEDIR.TAG").exists())
        self.assertTrue((self.root / "tagged/native-image.id").is_file())
        self.assertFalse((self.app / "node_modules").exists())

    def test_failed_candidate_keeps_dependencies_in_backup(self):
        self.dependency_fixture()
        self.env["FAIL_WEB"] = "1"
        with self.assertRaises(subprocess.CalledProcessError):
            self.prepare("failed-deps", "web")
        self.assertFalse((self.root / "failed-deps/source/apps/manabrew/node_modules/CACHEDIR.TAG").exists())

    def test_changed_lock_keeps_dependencies_in_backup(self):
        self.dependency_fixture('Path("yarn.lock").write_text("changed")')
        self.prepare("changed-lock", "web")
        self.assertFalse((self.root / "changed-lock/source/apps/manabrew/node_modules/CACHEDIR.TAG").exists())

    def test_existing_marker_is_not_overwritten(self):
        self.dependency_fixture('Path("node_modules/CACHEDIR.TAG").write_text("existing")')
        self.prepare("existing-marker", "web")
        self.assertEqual((self.root / "existing-marker/source/apps/manabrew/node_modules/CACHEDIR.TAG").read_text(),
                         "existing")

    def test_symlink_cache_is_not_marked(self):
        self.dependency_fixture(
            'Path("node_modules/installed").unlink()\n'
            'Path("node_modules").rmdir()\n'
            'Path("dist-target").mkdir()\n'
            'Path("node_modules").symlink_to("dist-target", target_is_directory=True)')
        self.prepare("linked-cache", "web")
        self.assertFalse((self.root / "linked-cache/source/apps/manabrew/dist-target/CACHEDIR.TAG").exists())

    def test_preexisting_tracked_dependencies_are_not_marked(self):
        self.dependency_fixture()
        cache = self.app / "node_modules"
        cache.mkdir()
        (cache / "unique").write_text("retained")
        self.git("add", "apps/manabrew/node_modules/unique")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "tracked dependency fixture")
        self.commit = self.git("rev-parse", "HEAD")
        self.prepare("tracked-cache", "web")
        candidate_cache = self.root / "tracked-cache/source/apps/manabrew/node_modules"
        self.assertEqual((candidate_cache / "unique").read_text(), "retained")
        self.assertFalse((candidate_cache / "CACHEDIR.TAG").exists())

    def test_reviewed_regressions_do_not_require_new_runtime_artifacts(self):
        for rel in (
            "forge-harness/src/test/java/forge/harness/common/HarnessPlayPlumbingTest.java",
            "scripts/forge-tests/controlled-large-recovery.mjs",
            "tests/e2e-ui/forge-wasm-autopass.mjs",
        ):
            with self.subTest(path=rel):
                target = self.commit_path("apps/manabrew/" + rel)
                plan = module.source_plan(self.source, self.commit, target)
                self.assertEqual(plan["components"], "none")
                self.assertFalse(plan["webImageSourceChanged"])
                self.assertFalse(plan["relayCompatibilityReview"])
                self.assertIn("apps/manabrew/" + rel, plan["changedPaths"])

        # UI PR with its browser regression is web-only, not an engine build.
        target = self.commit_path(
            "apps/manabrew/src/components/game/GameBoardAccessibility.tsx")
        plan = module.source_plan(self.source, self.commit, target)
        self.assertEqual(plan["components"], "web")
        self.assertFalse(plan["webImageSourceChanged"])
        self.assertFalse(plan["relayCompatibilityReview"])

        # Unknown Java tests and explicit build probes must not become
        # qualification-only merely because they live under src/test/.
        unknown = self.commit_path("apps/manabrew/forge-harness/src/test/java/UnknownProbe.java")
        plan = module.source_plan(self.source, target, unknown)
        self.assertEqual(plan["components"], "both")
        self.assertTrue(plan["webImageSourceChanged"])
        for rel in ("ReplayAiBudgetProbe.java", "EtbReplacementProbe.java",
                    "CardPropertyFastpathProbe.java", "MarvoClashTest.java",
                    "OptionalControllerLoopProbe.java", "DynamicSacrificeProbe.java"):
            self.assertIn("webimage", module.impact(
                "apps/manabrew/forge-harness/src/test/java/forge/harness/common/" + rel))

    def test_recovery_fixture_exception_is_exact_not_a_script_directory_exemption(self):
        for rel in ("scripts/forge-tests/journal-harness.mjs",
                    "scripts/forge-tests/unknown-recovery.mjs"):
            self.assertEqual(module.impact("apps/manabrew/" + rel),
                             {"native", "web", "webimage", "relay-review"})
        # The formerly standalone Marvo regression is now an explicit probe
        # of both engine builds, not a qualification-only input.
        self.assertEqual(module.impact(
            "apps/manabrew/forge-harness/src/test/java/forge/harness/common/MarvoClashTest.java"),
            {"native", "web", "webimage"})

    def test_internal_action_space_is_engine_input_not_relay_protocol(self):
        path = "apps/manabrew/forge-harness/src/main/java/forge/harness/common/ActionSpace.java"
        self.assertEqual(module.impact(path), {"native", "web", "webimage"})
        for rel in ("forge-harness/src/main/java/forge/harness/common/Other.java",
                    "forge-harness/src/main/java/forge/harness/protocol/Prompt.java",
                    "forge-harness/src/main/java/forge/harness/host/ManaBrewEngineAdapter.java",
                    "manabrew-rs/crates/self-hosted-node/src/host.rs",
                    "src/protocol/messages.ts"):
            self.assertIn("relay-review", module.impact("apps/manabrew/" + rel))

    def test_simple_ai_policy_requires_bot_artifacts_not_forge_webimage(self):
        path = "apps/manabrew/manabrew-rs/crates/manabot/src/agent/simple_ai.rs"
        target = self.commit_path(path)
        plan = module.source_plan(self.source, self.commit, target)
        self.assertEqual(plan["components"], "both")
        self.assertFalse(plan["webImageSourceChanged"])
        self.assertFalse(plan["relayCompatibilityReview"])
        self.assertEqual(module.impact(path), {"native", "web"})
        for rel in ("manabrew-rs/crates/manabot/Cargo.toml",
                    "manabrew-rs/crates/manabot/src/agent/mod.rs",
                    "manabrew-rs/crates/manabot/src/lib.rs"):
            self.assertEqual(module.impact("apps/manabrew/" + rel),
                             {"native", "web", "webimage", "relay-review"})

    def test_release_metadata_version_only_is_web_without_relay_review(self):
        for rel, old, new in [
            ("package.json", '{"version":"1.0.0","scripts":{"build":"vite"}}',
             '{"version":"1.0.1","scripts":{"build":"vite"}}'),
            ("src-tauri/tauri.conf.json", '{"version":"1.0.0"}', '{"version":"1.0.1"}'),
            ("src-tauri/Cargo.toml", '[package]\nname="manabrew"\nversion="1.0.0"',
             '[package]\nname="manabrew"\nversion="1.0.1"'),
            ("Cargo.lock", '[[package]]\nname="manabrew"\nversion="1.0.0"\n',
             '[[package]]\nname="manabrew"\nversion="1.0.1"\n'),
            ("ops/manifest.json", '{"version":1,"packages":{"manabrew":"1.0.0","other":"1.0.0"}}',
             '{"version":2,"packages":{"manabrew":"1.0.1","other":"1.0.0"}}'),
        ]:
            with self.subTest(path=rel):
                path = "apps/manabrew/" + rel
                base = self.commit_path(path, old)
                target = self.commit_path(path, new)
                plan = module.source_plan(self.source, base, target)
                self.assertEqual(plan["components"], "web")
                self.assertFalse(plan["relayCompatibilityReview"])
                self.assertFalse(plan["webImageSourceChanged"])
                self.assertIn("relay-review", module.impact(path))
                self.assertIn("relay-review", module.impact(path, self.source, self.commit, target))

    def test_dependency_changes_are_not_version_only(self):
        for rel, old, new in [
            ("package.json", '{"version":"1.0.0","dependencies":{"x":"1"}}',
             '{"version":"1.0.1","dependencies":{"x":"2"}}'),
            ("Cargo.lock", '[[package]]\nname="manabrew"\nversion="1.0.0"\n[[package]]\nname="x"\nversion="1.0.0"',
             '[[package]]\nname="manabrew"\nversion="1.0.1"\n[[package]]\nname="x"\nversion="1.0.1"'),
        ]:
            path = "apps/manabrew/" + rel
            base = self.commit_path(path, old)
            target = self.commit_path(path, new)
            plan = module.source_plan(self.source, base, target)
            self.assertEqual(plan["components"], "both")
            self.assertTrue(plan["relayCompatibilityReview"])

    def test_node_release_versions_preserve_build_impact_without_relay_review(self):
        for rel, old, new, components in [
            ("Cargo.lock",
             '[[package]]\nname="manabrew"\nversion="1.0.0"\n'
             '[[package]]\nname="self-hosted-node"\nversion="0.57.0"\n',
             '[[package]]\nname="manabrew"\nversion="1.0.2"\n'
             '[[package]]\nname="self-hosted-node"\nversion="0.57.2"\n', "both"),
            ("ops/manifest.json",
             '{"version":370,"packages":{"manabrew":"1.0.0","self-hosted-node":"0.57.0","other":"1.0.0"}}',
             '{"version":373,"packages":{"manabrew":"1.0.2","self-hosted-node":"0.57.2","other":"1.0.0"}}',
             "both"),
            (module.NATIVE_NODE + "Cargo.toml",
             '[package]\nname="self-hosted-node"\nversion="0.57.0"\n[dependencies]\nfoo="1"',
             '[package]\nname="self-hosted-node"\nversion="0.57.2"\n[dependencies]\nfoo="1"',
             "native"),
        ]:
            with self.subTest(path=rel):
                path = module.APP + rel
                base = self.commit_path(path, old)
                target = self.commit_path(path, new)
                plan = module.source_plan(self.source, base, target)
                self.assertEqual(plan["components"], components)
                self.assertFalse(plan["relayCompatibilityReview"])
                self.assertFalse(plan["webImageSourceChanged"])
                self.assertIn("relay-review", module.impact(path))
                self.assertIn("relay-review", module.impact(path, self.source, self.commit, target))

    def test_node_metadata_drift_keeps_conservative_impact(self):
        lock = ('[[package]]\nname="manabrew"\nversion="1.0.0"\n'
                '[[package]]\nname="self-hosted-node"\nversion="0.57.0"\n')
        manifest = '{"version":1,"packages":{"manabrew":"1.0.0","self-hosted-node":"0.57.0","other":"1.0.0"}}'
        cargo = '[package]\nname="self-hosted-node"\nversion="0.57.0"\n[dependencies]\nfoo="1"'
        for rel, old, changed in [
            ("Cargo.lock", lock, lock.replace("0.57.0", "0.57.1")
             + '[[package]]\nname="new-dependency"\nversion="1.0.0"\n'),
            ("Cargo.lock", lock, lock + '[[package]]\nname="self-hosted-node"\nversion="0.57.1"\n'),
            ("Cargo.lock", lock, lock.replace("0.57.0", "0.57.1")
             + 'source="registry+https://example.invalid"\n'),
            ("ops/manifest.json", manifest, manifest.replace('"other":"1.0.0"', '"other":"2.0.0"')),
            ("ops/manifest.json", manifest, manifest.replace('"version":1', '"version":true')),
            ("ops/manifest.json", manifest, manifest.replace('"version":1', '"version":1,"version":2')),
            ("ops/manifest.json", manifest, manifest.replace(',"self-hosted-node":"0.57.0"', '')),
            (module.NATIVE_NODE + "Cargo.toml", cargo, cargo.replace('foo="1"', 'foo="2"')),
            (module.NATIVE_NODE + "Cargo.toml", cargo, cargo.replace('name="self-hosted-node"', 'name="other"')),
            (module.NATIVE_NODE + "Cargo.toml", cargo, cargo.replace("0.57.0", "0.57.1-dev")),
            (module.NATIVE_NODE + "Cargo.toml", cargo, "not valid toml"),
        ]:
            with self.subTest(path=rel, changed=changed):
                path = module.APP + rel
                base = self.commit_path(path, old)
                target = self.commit_path(path, changed)
                self.assertEqual(module.impact(path, self.source, base, target),
                                 {"native", "web", "webimage", "relay-review"})

    def test_ai_notice_review_applies_only_to_exact_client_transition(self):
        before, after = "old reviewed client\n", "new reviewed client\n"
        for path in module.REVIEWED_AI_NOTICE:
            baseline = self.commit_path(path, before)
        for path in module.REVIEWED_AI_NOTICE:
            target = self.commit_path(path, after)
        fixture = {path: tuple(hashlib.sha256(value.encode()).hexdigest()
                              for value in (before, after))
                   for path in module.REVIEWED_AI_NOTICE}
        with patch.object(module, "REVIEWED_AI_NOTICE", fixture):
            for path in fixture:
                self.assertEqual(module.impact(path, self.source, baseline, target), {"web"})
                for start, end in ((target, baseline), (self.commit, target)):
                    self.assertIn("relay-review", module.impact(path, self.source, start, end))
                self.assertIn("relay-review", module.impact(path))
            plan = module.source_plan(self.source, baseline, target)
            self.assertEqual(plan["components"], "web")
            self.assertFalse(plan["webImageSourceChanged"])
            self.assertFalse(plan["relayCompatibilityReview"])
            for path in fixture:
                drift = self.commit_path(path, after + "unknown change\n")
                self.assertIn("relay-review", module.impact(path, self.source, baseline, drift))
            protocol = self.commit_path(module.APP + "src/protocol/messages.ts")
            self.assertTrue(module.source_plan(self.source, baseline, protocol)["relayCompatibilityReview"])
        test_path = module.APP + "src/components/prompts/internal/informational.test.ts"
        self.assertEqual(module.impact(test_path), set())
        self.assertIn("relay-review", module.impact(test_path.replace("informational", "other")))

    def test_card_preview_recovery_exact_transition_stays_web_only(self):
        before, after = "old reviewed presentation\n", "new reviewed presentation\n"
        reviewed_paths = {
            module.APP + rel for rel in (
                "src/components/game/game.utils.ts", "src/hooks/useHandDrag.ts",
                "src/lib/cardComposition.ts", "src/lib/cardFaceStore.ts",
                "src/lib/cardRenderTypes.ts", "src/lib/cardRenderer.ts", "src/views/Game.tsx",
            )
        }
        self.assertEqual(set(module.REVIEWED_CARD_PREVIEW_RECOVERY), reviewed_paths)
        self.assertTrue(all(len(pair) == 2 and pair[0] != pair[1] and
                            all(len(digest) == 64 for digest in pair)
                            for pair in module.REVIEWED_CARD_PREVIEW_RECOVERY.values()))
        for path in sorted(reviewed_paths):
            baseline = self.commit_path(path, before)
        for path in sorted(reviewed_paths):
            target = self.commit_path(path, after)
        for path in (
            ".github/workflows/manabrew-harness-tests.yml",
            module.APP + "docs/agents/GAME_CARD_PREVIEW.md",
            module.APP + "src/components/game/game.utils.test.ts",
        ):
            target = self.commit_path(path)
            self.assertEqual(module.impact(path), set())
        fixture = {path: tuple(hashlib.sha256(value.encode()).hexdigest()
                              for value in (before, after))
                   for path in reviewed_paths}
        with patch.object(module, "REVIEWED_CARD_PREVIEW_RECOVERY", fixture):
            for path in fixture:
                self.assertEqual(module.impact(path, self.source, baseline, target), {"web"})
                self.assertIn("relay-review", module.impact(path, self.source, target, baseline))
                self.assertIn("relay-review", module.impact(path, self.source, self.commit, target))
                self.assertIn("relay-review", module.impact(path))
            plan = module.source_plan(self.source, baseline, target)
            self.assertEqual(plan["components"], "web")
            self.assertFalse(plan["relayCompatibilityReview"])
            self.assertFalse(plan["webImageSourceChanged"])
            for path in sorted(fixture):
                drift = self.commit_path(path, after + "unknown change\n")
                self.assertIn("relay-review", module.impact(path, self.source, baseline, drift))
            protocol = self.commit_path(module.APP + "src/protocol/messages.ts")
            self.assertTrue(module.source_plan(self.source, baseline, protocol)["relayCompatibilityReview"])
        self.assertIn("relay-review", module.impact(module.APP + "src/components/game/other.test.ts"))
        self.assertIn("relay-review", module.impact(".github/workflows/unknown-harness-tests.yml"))

    def test_reviewed_render_paths_keep_protocol_gate_for_other_ui(self):
        for path in module.RENDER_FILES:
            self.assertEqual(module.impact("apps/manabrew/" + path), {"web"})
        self.assertIn("relay-review", module.impact("apps/manabrew/src/protocol/messages.ts"))
        self.assertIn("relay-review", module.impact("apps/manabrew/src/components/Lobby.tsx"))

    def test_pixi_board_is_web_only_but_its_neighbours_keep_the_relay_gate(self):
        for rel in ("src/pixi/BoardCanvas.tsx", "src/pixi/board/BoardScene.ts",
                    "src/pixi/prompts/PromptModalLayer.ts", "src/pixi/constants.ts"):
            self.assertEqual(module.impact("apps/manabrew/" + rel), {"web"})
        for rel in ("src/pixiHelpers.ts",
                    "src/stores/useServerStore.ts", "src/platform/web.ts",
                    "src/protocol/game.ts"):
            self.assertIn("relay-review", module.impact("apps/manabrew/" + rel))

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

    def test_relay_room_change_does_not_rebuild_either_engine(self):
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/manabrew-server/src/room.rs")
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/manabrew-server/tests/session_ownership.rs")
        plan = module.source_plan(self.source, self.commit, target)
        self.assertEqual(plan["components"], "none")
        self.assertTrue(plan["relayCompatibilityReview"])
        self.assertFalse(plan["webImageSourceChanged"])
        web = self.prepare("relay-base", "web", self.commit)
        info = json.loads((Path(web["webDist"]) / "forge-build-info.json").read_text())
        target = self.commit_path("apps/manabrew/src/components/Lobby.tsx")
        snapshot = module.live_snapshot(self.live_fixture(info))
        plan = module.plan_live(self.source, target, snapshot)
        self.assertEqual(plan["components"], "web")
        self.assertTrue(plan["relayCompatibilityReview"])
        self.assertFalse(plan["webImageSourceChanged"])
        self.assertEqual(plan["nativeNodesNeedingUpdate"], [])
        info.update(sourceCommit=target, sourceTree=self.git("rev-parse", "HEAD^{tree}"))
        plan = module.plan_live(self.source, target, module.live_snapshot(self.live_fixture(info)))
        self.assertEqual(plan["components"], "none")
        self.assertFalse(plan["webImageSourceChanged"])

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

    def live_fixture(self, web_info=None, native=None, changed_manifest=False,
                     wrong_info=False, changed_nodes=False):
        native = native or [self.commit] * 4
        raw_info = json.dumps(web_info).encode() if web_info is not None else None
        entries = []
        if raw_info is not None:
            entries.append({"url": "/forge-build-info.json", "bytes": len(raw_info),
                            "sha256": module.hashlib.sha256(raw_info).hexdigest()})
            entries.append({"url": "/forge.wasm", "bytes": 40,
                            "sha256": web_info["forgeWebImageSha256"]})
        manifest = json.dumps({"version": "a" * 20, "files": entries}).encode()
        manifest_calls = 0
        node_calls = 0

        def remote(*args, **kwargs):
            nonlocal manifest_calls, node_calls
            if args[0] == "curl":
                if args[-1].endswith("offline-assets.json"):
                    manifest_calls += 1
                    return manifest + (b" " if changed_manifest and manifest_calls > 1 else b"")
                if args[-1].endswith("forge-build-info.json"):
                    return raw_info + (b" " if wrong_info else b"")
            if args[3] == "inspect":
                node_calls += 1
                offset = 1 if changed_nodes and node_calls > 1 else 0
                return ("\n".join(f"/{name} {i + 16 + offset:064x} sha256:{i + 1:064x} true"
                                  for i, name in enumerate(module.HOSTED_NODES))).encode()
            if args[3:5] == ("image", "inspect"):
                iid = args[-1]
                label = native[int(iid.split(":")[1], 16) - 1]
                return f"{iid} {label or '<no value>'}".encode()
            raise AssertionError(args)

        return remote

    def test_live_legacy_web_is_conservatively_rebuilt(self):
        snapshot = module.live_snapshot(self.live_fixture())
        plan = module.plan_live(self.source, self.commit, snapshot)
        self.assertEqual(plan["components"], "web")
        self.assertTrue(plan["webImageSourceChanged"])
        self.assertEqual(plan["nativeNodesNeedingUpdate"], [])

    def test_live_exact_web_and_mixed_native_versions(self):
        web = self.prepare("web", "web")
        info = json.loads((Path(web["webDist"]) / "forge-build-info.json").read_text())
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/self-hosted-node/src/host.rs")
        snapshot = module.live_snapshot(self.live_fixture(info, [target, self.commit, target, None]))
        plan = module.plan_live(self.source, target, snapshot)
        self.assertEqual(plan["components"], "native")
        self.assertEqual(plan["nativeNodesNeedingUpdate"],
                         sorted([module.HOSTED_NODES[1], module.HOSTED_NODES[3]]))

    def test_live_web_app_revision_does_not_hide_stale_engine(self):
        old = self.prepare("old", "web")
        info = json.loads((Path(old["webDist"]) / "forge-build-info.json").read_text())
        target = self.commit_path("apps/manabrew/patches/forge-ai-test.patch")
        info.update(sourceCommit=target, sourceTree=self.git("rev-parse", "HEAD^{tree}"))
        snapshot = module.live_snapshot(self.live_fixture(info, [target] * 4))
        plan = module.plan_live(self.source, target, snapshot)
        self.assertEqual(plan["components"], "web")
        self.assertTrue(plan["webImageSourceChanged"])

    def test_live_refuses_manifest_drift_and_bad_metadata(self):
        web = self.prepare("web", "web")
        info = json.loads((Path(web["webDist"]) / "forge-build-info.json").read_text())
        for remote in (self.live_fixture(info, changed_manifest=True),
                       self.live_fixture(info, wrong_info=True),
                       self.live_fixture(info, changed_nodes=True)):
            with self.assertRaises(ValueError):
                module.live_snapshot(remote)

    def test_native_image_exact_revision_and_tree_can_be_reused(self):
        old = self.prepare("old", "native")
        self.env["WRONG_NATIVE_REVISION"] = "1"  # Must not start a build.
        new = self.prepare("new", "native", reuse_native=old["nativeImageId"])
        self.assertTrue(new["nativeImageReused"])
        self.assertEqual(new["nativeImageId"], old["nativeImageId"])
        self.assertFalse((self.root / "new/source/apps/manabrew/dist").exists())
        target = self.commit_path("apps/manabrew/patches/forge-new.patch")
        with self.assertRaises(ValueError):
            self.prepare("drift", "native", target, reuse_native=old["nativeImageId"])

    def test_native_image_reuses_actual_origin_for_shared_probe_only_change(self):
        old = self.prepare("native-before", "native")
        target = self.commit_path("apps/manabrew/forge-harness/src/test/java/forge/harness/common/CardPropertyFastpathProbe.java")
        self.env["WRONG_NATIVE_REVISION"] = "1"  # No native build permitted.
        new = self.prepare("combined-after", "both", target, reuse_native=old["nativeImageId"])
        self.assertEqual(new["sourceCommit"], target)
        self.assertEqual(new["nativeSourceCommit"], old["sourceCommit"])
        self.assertEqual(new["nativeSourceTree"], old["sourceTree"])
        self.assertTrue(new["nativeImageReused"])
        self.assertEqual(new["nativeImageId"], old["nativeImageId"])
        plan = module.source_plan(self.source, self.commit, target)
        self.assertEqual(plan["components"], "web")
        self.assertTrue(plan["webImageSourceChanged"])
        changed = self.commit_path("apps/manabrew/forge-harness/src/main/java/forge/harness/common/ActionSpace.java")
        with self.assertRaisesRegex(ValueError, "Native build inputs changed"):
            self.prepare("engine-drift", "both", changed, reuse_native=old["nativeImageId"])

    def test_unused_optional_loop_import_cleanup_preserves_native_identity(self):
        path = ("apps/manabrew/forge-harness/src/test/java/forge/harness/common/"
                "OptionalControllerLoopProbe.java")
        imports = ("import forge.game.GameEndReason;\n"
                   "import forge.game.ability.AbilityKey;\n")
        body = "package forge.harness.common;\nclass OptionalControllerLoopProbe {}\n"
        original = "package forge.harness.common;\n" + imports + body.split("\n", 1)[1]
        baseline = self.commit_path(path, original)
        old = self.prepare("optional-before", "native", baseline)
        target = self.commit_path(path, body)
        plan = module.source_plan(self.source, baseline, target)
        self.assertEqual(plan["components"], "web")
        self.assertTrue(plan["webImageSourceChanged"])
        self.assertFalse(plan["relayCompatibilityReview"])
        self.env["WRONG_NATIVE_REVISION"] = "1"  # No native rebuild permitted.
        new = self.prepare("optional-after", "both", target, reuse_native=old["nativeImageId"])
        self.assertTrue(new["nativeImageReused"])
        self.assertEqual(new["nativeImageId"], old["nativeImageId"])
        self.assertEqual(new["nativeSourceCommit"], baseline)
        self.assertEqual(new["nativeSourceTree"], old["sourceTree"])
        self.assertIn("native", module.impact(path))  # No committed evidence.
        self.assertIn("native", module.impact(path, self.source, self.commit, target))
        for changed in (body.replace("{}", "{ int changed; }"),
                        original.replace("import forge.game.GameEndReason;\n", "")):
            drift = self.commit_path(path, changed)
            self.assertIn("native", module.impact(path, self.source, baseline, drift))
        referenced = original.replace("{}", "{ GameEndReason reason; }")
        used = self.commit_path(path, referenced)
        removed = self.commit_path(path, referenced.replace(imports, ""))
        self.assertIn("native", module.impact(path, self.source, used, removed))

    def test_hosted_cleanup_requires_both_exact_committed_transitions(self):
        backend, journal = module.REVIEWED_HOSTED_CLEANUP
        self.commit_path(backend, "old backend")
        base = self.commit_path(journal, "old journal")
        partial = self.commit_path(backend, "new backend")
        target = self.commit_path(journal, "new journal")
        drift = self.commit_path(journal, "new journal + unknown edit")
        review = {"native", "relay-review"}
        self.assertEqual(module.impact(backend, self.source, base, target), review)
        pairs = {path: tuple(hashlib.sha256((prefix + name).encode()).hexdigest()
                             for prefix in ("old ", "new "))
                 for path, name in ((backend, "backend"), (journal, "journal"))}
        with patch.object(module, "REVIEWED_HOSTED_CLEANUP", pairs):
            for path in pairs:
                self.assertEqual(module.impact(path), review)
                for start, end in ((self.commit, target), (base, partial),
                                   (partial, target), (target, base), (base, drift)):
                    self.assertEqual(module.impact(path, self.source, start, end), review)
                self.assertEqual(module.impact(path, self.source, base, target), {"native"})
            plan = module.source_plan(self.source, base, target)
            self.assertEqual(plan["components"], "native")
            self.assertFalse(plan["relayCompatibilityReview"])
            extra = self.commit_path(module.HOSTED_BACKEND + "another.rs")
            self.assertTrue(module.source_plan(self.source, base, extra)["relayCompatibilityReview"])

    def test_reviewed_upstream_v31023_requires_exact_committed_transitions(self):
        transitions = module.REVIEWED_UPSTREAM_V31023
        before = "old reviewed source\n"
        after = "new reviewed source\n"
        for path in transitions:
            baseline = self.commit_path(path, before)
        for path in transitions:
            target = self.commit_path(path, after)
        fixture = {path: (tuple(hashlib.sha256(value.encode()).hexdigest()
                                 for value in (before, after)), effects)
                   for path, (_, effects) in transitions.items()}
        for path in transitions:
            self.assertIn("relay-review", module.impact(path, self.source, baseline, target))
        with patch.object(module, "REVIEWED_UPSTREAM_V31023", fixture):
            for path, (_, effects) in fixture.items():
                self.assertIn("relay-review", module.impact(path))
                self.assertIn("relay-review", module.impact(path, self.source, target, baseline))
                self.assertEqual(module.impact(path, self.source, baseline, target), set(effects))
            plan = module.source_plan(self.source, baseline, target)
            self.assertEqual(plan["components"], "both")
            self.assertTrue(plan["webImageSourceChanged"])
            self.assertFalse(plan["relayCompatibilityReview"])
            for path in fixture:
                drift = self.commit_path(path, after + "unknown change\n")
                self.assertIn("relay-review", module.impact(path, self.source, baseline, drift))
            unknown = self.commit_path("apps/manabrew/manabrew-rs/crates/manabrew-server/src/new.rs")
            self.assertTrue(module.source_plan(self.source, baseline, unknown)["relayCompatibilityReview"])

    def test_reviewed_checkpoint_serialization_requires_exact_committed_transition(self):
        path = ("apps/manabrew/forge-harness/src/main/java/forge/harness/host/"
                "GameCheckpoint.java")
        before = "class GameCheckpoint { /* old serializer */ }\n"
        after = "class GameCheckpoint { /* reviewed serializer */ }\n"
        baseline = self.commit_path(path, before)
        target = self.commit_path(path, after)
        reviewed = tuple(hashlib.sha256(value.encode()).hexdigest()
                         for value in (before, after))
        unknown = {"native", "web", "webimage", "relay-review"}
        # Synthetic committed bytes never satisfy the real reviewed hashes.
        self.assertEqual(module.impact(path, self.source, baseline, target), unknown)
        with patch.object(module, "REVIEWED_GAME_CHECKPOINT_SERIALIZATION", reviewed):
            self.assertEqual(module.impact(path), unknown)
            self.assertEqual(module.impact(path, self.source, self.commit, target), unknown)
            self.assertEqual(module.impact(path, self.source, target, baseline), unknown)
            self.assertEqual(module.impact(path, self.source, baseline, target),
                             {"native", "web", "webimage"})
            plan = module.source_plan(self.source, baseline, target)
            self.assertEqual(plan["components"], "both")
            self.assertTrue(plan["webImageSourceChanged"])
            self.assertFalse(plan["relayCompatibilityReview"])
            drift = self.commit_path(path, after + "// unreviewed change\n")
            self.assertEqual(module.impact(path, self.source, baseline, drift), unknown)
            self.assertEqual(module.impact(path, self.source, target, drift), unknown)
            other = path.replace("GameCheckpoint.java", "Other.java")
            other_base = self.commit_path(other, before)
            other_target = self.commit_path(other, after)
            self.assertEqual(module.impact(other, self.source, other_base, other_target),
                             unknown)

    def test_reviewed_cover_preload_requires_exact_committed_transition(self):
        path = "apps/manabrew/src/lib/appInit.ts"
        before = "export const coverWarmup = true;\n"
        after = "export const coverWarmup = false;\n"
        base = self.commit_path(path, before)
        target = self.commit_path(path, after)
        reviewed = tuple(hashlib.sha256(value.encode()).hexdigest()
                         for value in (before, after))
        unknown = {"web", "relay-review"}
        self.assertEqual(module.impact(path, self.source, base, target), unknown)
        with patch.object(module, "REVIEWED_COVER_PRELOAD_REMOVAL", reviewed):
            self.assertEqual(module.impact(path), unknown)
            self.assertEqual(module.impact(path, self.source, self.commit, target), unknown)
            self.assertEqual(module.impact(path, self.source, target, base), unknown)
            self.assertEqual(module.impact(path, self.source, base, target), {"web"})
            plan = module.source_plan(self.source, base, target)
            self.assertEqual(plan["components"], "web")
            self.assertFalse(plan["relayCompatibilityReview"])
            self.assertFalse(plan["webImageSourceChanged"])
            drift = self.commit_path(path, after + "// unrelated edit\n")
            self.assertEqual(module.impact(path, self.source, base, drift), unknown)
            self.assertEqual(module.impact(path, self.source, target, drift), unknown)
            self.assertEqual(module.impact("apps/manabrew/src/lib/appInit.test.ts"), set())

    def test_native_image_wrong_source_tree_is_rejected(self):
        self.env["WRONG_NATIVE_TREE"] = "1"
        with self.assertRaises(ValueError):
            self.prepare("wrong", "native")

    def test_relay_with_same_revision_is_not_native_forge(self):
        self.env["WRONG_NATIVE_ROLE"] = "1"
        with self.assertRaises(ValueError):
            self.prepare("relay", "native")

    def test_refuses_unpinned_revision_and_inside_source_output(self):
        with self.assertRaises(ValueError):
            self.prepare("wrong", revision="main")
        with self.assertRaises(ValueError):
            module.prepare(self.source, self.source / "candidate", "HEAD",
                           "web", str(self.container))


if __name__ == "__main__":
    unittest.main()
