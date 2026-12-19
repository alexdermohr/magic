"""Focused fixtures for the real deck-only reconciliation control flow."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from urllib.request import urlopen

spec = importlib.util.spec_from_file_location(
    "deck_reconcile", Path(__file__).with_name("reconcile-deck-release.py"))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

OLD = "1" * 20
NEW = "2" * 20
REV = "3" * 40
OLD_HASHES = {"deck": "4" * 64}
NEW_HASHES = {"deck": "5" * 64}
OLD_STATE = (OLD, "6" * 64, OLD_HASHES)
NEW_STATE = (NEW, "7" * 64, NEW_HASHES)


class ReconcileTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for name in ("refresh_source", "live_state", "build_candidate",
                     "qualify", "stage_release", "activate", "busy_hint"):
            mock = patch.object(sync, name)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)
        self.refresh_source.return_value = (REV, NEW_HASHES)
        self.live_state.return_value = OLD_STATE
        self.build_candidate.return_value = (self.root / "release", NEW, NEW_STATE[1])
        self.busy_hint.return_value = False
        self.activate.return_value = True

    def test_unchanged_never_builds_even_with_apply(self):
        self.live_state.return_value = (OLD, OLD_STATE[1], NEW_HASHES)
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["status"], "unchanged")
        self.build_candidate.assert_not_called()
        self.qualify.assert_not_called()
        self.stage_release.assert_not_called()
        self.activate.assert_not_called()

    def test_default_reports_change_without_build_or_mutation(self):
        self.refresh_source.return_value = (REV, {"added": "8" * 64})
        result = sync.reconcile(self.root)
        self.assertEqual(result["status"], "changed")
        self.assertEqual(result["changedDecks"], ["added", "deck"])
        self.build_candidate.assert_not_called()
        self.activate.assert_not_called()

    def test_connected_seats_defer_before_expensive_build(self):
        self.busy_hint.return_value = True
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "connected seats")
        self.build_candidate.assert_not_called()
        self.activate.assert_not_called()

    def test_connected_seats_after_qualification_defer(self):
        self.busy_hint.side_effect = [False, True]
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "connected seats")
        self.qualify.assert_called_once()
        self.stage_release.assert_not_called()
        self.activate.assert_not_called()

    def test_source_change_after_transfer_never_activates(self):
        self.refresh_source.side_effect = [(REV, NEW_HASHES), (REV, NEW_HASHES),
                                           ("a" * 40, OLD_HASHES)]
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "deck source changed")
        self.stage_release.assert_called_once()
        self.activate.assert_not_called()

    def test_remote_explicit_refusal_is_deferred(self):
        self.activate.return_value = False
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "remote activation refused")
        self.assertEqual(self.live_state.call_count, 2)

    def test_matrix_failure_never_stages(self):
        self.qualify.side_effect = RuntimeError("matrix failed")
        with self.assertRaisesRegex(RuntimeError, "matrix failed"):
            sync.reconcile(self.root, apply=True)
        self.stage_release.assert_not_called()
        self.activate.assert_not_called()

    def test_changed_decks_during_build_defer(self):
        self.refresh_source.side_effect = [(REV, NEW_HASHES), ("9" * 40, {"new": "8" * 64})]
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "deck source changed")
        self.stage_release.assert_not_called()
        self.activate.assert_not_called()

    def test_new_web_release_during_build_defers(self):
        self.live_state.side_effect = [OLD_STATE, ("8" * 20, "9" * 64, OLD_HASHES)]
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["reason"], "live base changed")
        self.stage_release.assert_not_called()
        self.activate.assert_not_called()

    def test_exact_qualification_and_activation_then_live_readback(self):
        self.refresh_source.side_effect = [(REV, NEW_HASHES), ("9" * 40, NEW_HASHES), ("a" * 40, NEW_HASHES)]
        self.live_state.side_effect = [OLD_STATE, OLD_STATE, NEW_STATE]
        result = sync.reconcile(self.root, apply=True)
        self.assertEqual(result["status"], "activated")
        self.qualify.assert_called_once_with(self.root / "release", NEW, REV, 1)
        self.stage_release.assert_called_once_with(self.root / "release", NEW, NEW_STATE[1])
        self.activate.assert_called_once_with(NEW, NEW_STATE[1], OLD)

    def test_readback_mismatch_is_not_success(self):
        self.live_state.side_effect = [OLD_STATE, OLD_STATE, OLD_STATE]
        with self.assertRaisesRegex(RuntimeError, "Live deck release readback mismatch"):
            sync.reconcile(self.root, apply=True)


class ForgePreparationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source = self.root / "release-source"
        self.plan = {"components": "native", "sourceCommit": REV, "sourceTree": "a" * 40,
                     "relayCompatibilityReview": False}
        self.calls = []
        self.tool = {"plan_live": lambda *args: self.plan, "live_snapshot": lambda _: {},
                     "prepare": self.build, "verify_native_image": self.verify_image}
        ctx = patch.object(sync, "forge_tool", return_value=self.tool)
        ctx.start()
        self.addCleanup(ctx.stop)

    def verify_image(self, container, iid, commit, tree):
        self.assertEqual((container, commit, tree), ("podman", REV, "a" * 40))
        return iid

    def build(self, source, candidate, revision, components, container):
        self.calls.append((source, revision, components, container))
        candidate.mkdir()
        return {"status": "built", "candidate": str(candidate), "sourceCommit": REV,
                "sourceTree": "a" * 40, "nativeImageId": "sha256:" + "b" * 64}

    def prepare(self, apply=True):
        return sync.prepare_forge_candidate(self.root, self.source, REV, apply)

    def test_noop_does_not_build_or_create_candidate_directory(self):
        self.plan["components"] = "none"
        self.assertEqual(self.prepare()["status"], "unchanged")
        self.assertEqual(self.calls, [])
        self.assertFalse((self.root / "forge-candidates").exists())

    def test_dry_run_never_builds(self):
        self.assertEqual(self.prepare(False)["status"], "planned")
        self.assertEqual(self.calls, [])

    def test_routine_defers_incompatible_relay_before_preparing_candidate(self):
        with patch.object(sync, "relay_identity", return_value={"sourceCommit": REV}), \
                patch.object(sync, "routine_compatible", return_value=False):
            for components in ("native", "none"):
                self.plan["components"] = components
                result = sync.prepare_forge_candidate(self.root, self.source, REV, True,
                                                       routine_only=True)
                self.assertEqual(result["status"], "deferred")
                self.assertEqual(result["reason"], "relay compatibility review required")
                self.assertTrue(result["relayCompatibilityReview"])
        self.assertEqual(self.calls, [])
        self.assertFalse((self.root / "forge-candidates").exists())

    def test_routine_prepares_when_relay_is_compatible(self):
        with patch.object(sync, "relay_identity", return_value={"sourceCommit": REV}), \
                patch.object(sync, "routine_compatible", return_value=True):
            result = sync.prepare_forge_candidate(self.root, self.source, REV, True,
                                                   routine_only=True)
        self.assertEqual(result["status"], "prepared")
        self.assertEqual(len(self.calls), 1)

    def test_release_mode_passes_routine_guard_and_does_not_deliver_deferred(self):
        with patch.object(sync, "reconcile", return_value={"status": "unchanged"}), \
                patch.object(sync, "command", return_value=REV.encode()), \
                patch.object(sync, "prepare_forge_candidate", return_value={"status": "deferred"}) as forge, \
                patch.object(sync, "deliver_forge") as deliver:
            result = sync.reconcile_release(self.root, True, activate_forge=True)
        self.assertEqual(result["forge"]["status"], "deferred")
        forge.assert_called_once_with(self.root, self.source, REV, True, routine_only=True)
        deliver.assert_not_called()

    def test_timer_reuses_exact_prepared_candidate_without_second_build(self):
        first = self.prepare()
        second = self.prepare()
        self.assertEqual(first["status"], "prepared")
        self.assertEqual(first["activation"], "not-attempted")
        self.assertFalse(first["reused"])
        self.assertTrue(second["reused"])
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(first["candidate"], second["candidate"])

    def test_incomplete_candidate_is_not_overwritten_or_rebuilt(self):
        candidate = self.root / "forge-candidates" / (REV + "-native")
        candidate.mkdir(parents=True)
        (candidate / "partial").write_text("evidence")
        with self.assertRaisesRegex(RuntimeError, "Incomplete Forge candidate"):
            self.prepare()
        self.assertEqual(self.calls, [])
        self.assertTrue((candidate / "partial").exists())

    def test_candidate_metadata_cannot_claim_a_different_source(self):
        result = self.prepare()
        record = Path(result["candidate"]) / "prepared.json"
        data = json.loads(record.read_text())
        data["sourceTree"] = "d" * 40
        record.write_text(json.dumps(data))
        with self.assertRaisesRegex(RuntimeError, "source identity"):
            self.prepare()
        self.assertEqual(len(self.calls), 1)

    def test_native_image_drift_is_not_success(self):
        self.prepare()
        self.tool["verify_native_image"] = lambda *args: "wrong"
        with self.assertRaisesRegex(RuntimeError, "image is unavailable"):
            self.prepare()
        self.assertEqual(len(self.calls), 1)

    def test_release_mode_keeps_existing_deck_reconcile_in_same_run(self):
        with patch.object(sync, "reconcile", return_value={"status": "unchanged"}) as decks, \
                patch.object(sync, "command", return_value=REV.encode()), \
                patch.object(sync, "prepare_forge_candidate", return_value={"status": "prepared"}) as forge:
            result = sync.reconcile_release(self.root, apply=True)
        self.assertEqual(result["decks"]["status"], "unchanged")
        self.assertEqual(result["forge"]["status"], "prepared")
        decks.assert_called_once_with(self.root, True, source=self.source,
                                      refresh=sync.refresh_release_source)
        forge.assert_called_once_with(self.root, self.source, REV, True)


class ForgeCandidateEquivalenceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.source = self.root / "release-source"
        self.source.mkdir()
        self.git("init", "-q")
        self.base = self.commit_path("apps/manabrew/forge-harness/base.txt")
        self.candidates = self.root / "forge-candidates"
        self.candidates.mkdir()
        self.tool = sync.forge_tool()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.source), *args],
                                       text=True).strip()

    def commit_path(self, path):
        p = self.source / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("changed")
        self.git("add", "--", path)
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "change")
        return self.git("rev-parse", "HEAD")

    def plan(self, components, commit):
        return {"sourceCommit": commit, "sourceTree": self.git("rev-parse", commit + "^{tree}"),
                "components": components, "relayCompatibilityReview": False}

    def prior(self, components):
        candidate = self.candidates / (self.base + "-" + components)
        candidate.mkdir()
        return candidate

    def choose(self, plan):
        return sync.compatible_candidate(self.candidates, self.source, plan, self.tool)

    def test_only_release_tool_changes_reuse_original_candidate_identity(self):
        candidate = self.prior("both")
        for name in ("prepare-forge-release.py", "reconcile-deck-release.py",
                     "activate-web-release.py", "test_deck_reconcile.py",
                     "test_prepare_forge_release.py", "manabrew-deck-reconcile.service"):
            target = self.commit_path("apps/manabrew/ops/commonserver/" + name)
        selected, binding = self.choose(self.plan("both", target))
        self.assertEqual(selected, candidate)
        self.assertEqual(binding["sourceCommit"], self.base)
        self.assertEqual(binding["sourceTree"], self.git("rev-parse", self.base + "^{tree}"))

    def test_incomplete_web_candidate_reuses_only_verified_native_image(self):
        prior = self.prior("both")
        iid = "sha256:" + "b" * 64
        (prior / "native-image.id").write_text(iid + chr(10))
        target = self.commit_path("apps/manabrew/forge-harness/src/test/java/forge/harness/common/CardPropertyFastpathProbe.java")
        checked = []
        def verify(source, desired, container, image):
            checked.append((source, desired, container, image))
            return self.base, self.git("rev-parse", self.base + "^{tree}")
        self.tool["reusable_native_image"] = verify
        self.assertEqual(sync.find_reusable_native(self.candidates, self.source, target, self.tool), iid)
        self.assertEqual(checked, [(self.source, target, "podman", iid)])
        self.assertFalse((prior / "prepared.json").exists())
        self.tool["reusable_native_image"] = lambda *args: (_ for _ in ()).throw(ValueError("Native inputs changed"))
        self.assertIsNone(sync.find_reusable_native(self.candidates, self.source, target, self.tool))
        self.assertTrue((prior / "native-image.id").is_file())

    def web_reuse_fixture(self):
        candidate = self.prior("both")
        target = self.commit_path("apps/manabrew/src/components/game/GameBoardAccessibility.tsx")
        tree = self.git("rev-parse", self.base + "^{tree}")
        wasm, js, digest = "a" * 64, "b" * 64, "c" * 64
        plan = self.plan("web", target)
        plan.update(webImageSourceChanged=False, live={"webBuildInfo": {
            "forgeWebImageSourceCommit": self.base, "forgeWebImageSourceTree": tree,
            "forgeWebImageSha256": wasm, "forgeWebImageJsSha256": js,
        }})
        record = {"status": "built", "candidate": str(candidate), "sourceCommit": self.base,
                  "forgeWebImageSourceCommit": self.base, "forgeWebImageSha256": wasm,
                  "forgeWebImageJsSha256": js, "webBuildInfoSha256": digest}
        (candidate / "prepared.json").write_text(json.dumps(record))
        prior = (candidate / "source/apps/manabrew/packages/forge-wasm",
                 self.base, tree, wasm, js)
        return candidate, target, plan, record, prior, digest

    def test_webimage_reuse_requires_live_exact_engine_identity(self):
        candidate, target, plan, record, prior, digest = self.web_reuse_fixture()
        with patch.dict(self.tool, {"reusable_webimage": lambda *args: prior}):
            self.assertEqual(sync.find_reusable_webimage(
                self.candidates, self.source, plan, self.tool), (candidate, digest))
            changed = {**plan, "webImageSourceChanged": True}
            self.assertIsNone(sync.find_reusable_webimage(
                self.candidates, self.source, changed, self.tool))
            wrong = (*prior[:2], "0" * 40, *prior[3:])
            self.tool["reusable_webimage"] = lambda *args: wrong
            self.assertIsNone(sync.find_reusable_webimage(
                self.candidates, self.source, plan, self.tool))
            self.tool["reusable_webimage"] = lambda *args: (_ for _ in ()).throw(
                ValueError("corrupt cached bytes"))
            self.assertIsNone(sync.find_reusable_webimage(
                self.candidates, self.source, plan, self.tool))
        (candidate / "prepared.json").write_text(json.dumps(
            {**record, "forgeWebImageJsSha256": "0" * 64}))
        self.tool["reusable_webimage"] = lambda *args: self.fail("Wrong live identity must not be used")
        self.assertIsNone(sync.find_reusable_webimage(
            self.candidates, self.source, plan, self.tool))

    def test_web_only_preparation_passes_verified_existing_engine_to_builder(self):
        candidate, target, plan, record, prior, digest = self.web_reuse_fixture()
        expected = self.candidates / (target + "-web")
        def prepare(source, output, revision, components, container, **options):
            self.assertEqual((source, output, revision, components, container),
                             (self.source, expected, target, "web", "podman"))
            self.assertEqual(options, {"reuse_webimage": candidate, "reuse_info_sha": digest})
            output.mkdir()
            return {"status": "built"}
        self.tool.update(plan_live=lambda *args: plan, live_snapshot=lambda _: {},
                         reusable_webimage=lambda *args: prior, prepare=prepare)
        with (patch.object(sync, "forge_tool", return_value=self.tool),
              patch.object(sync, "verify_prepared_forge") as verify):
            result = sync.prepare_forge_candidate(self.root, self.source, target, True)
        self.assertEqual(result["status"], "prepared")
        verify.assert_called_once()
        self.assertTrue((expected / "prepared.json").is_file())

    def test_engine_change_never_reuses_previous_candidate(self):
        self.prior("both")
        target = self.commit_path("apps/manabrew/patches/forge-changed.patch")
        plan = self.plan("both", target)
        self.assertEqual(self.choose(plan), (self.candidates / (target + "-both"), plan))

    def test_web_candidate_includes_deck_inputs_but_native_does_not(self):
        self.prior("web")
        native = self.prior("native")
        target = self.commit_path("decks/test/current.txt")
        plan = self.plan("web", target)
        self.assertEqual(self.choose(plan), (self.candidates / (target + "-web"), plan))
        self.assertEqual(self.choose(self.plan("native", target))[0], native)

    def test_unknown_shared_input_and_exact_candidate_priority(self):
        self.prior("native")
        target = self.commit_path("apps/manabrew/new-shared-input")
        plan = self.plan("native", target)
        exact = self.candidates / (target + "-native")
        self.assertEqual(self.choose(plan), (exact, plan))
        exact.mkdir()
        self.assertEqual(self.choose(plan), (exact, plan))

    def test_full_candidate_reuses_web_after_native_phase(self):
        candidate = self.prior("both")
        plan = self.plan("web", self.base)
        self.assertEqual(self.choose(plan), (candidate, plan))
        plan = self.plan("native", self.base)
        self.assertEqual(self.choose(plan), (candidate, plan))

    def test_profile_candidate_survives_repository_checks_only(self):
        candidate = self.prior("both")
        for path in sorted(self.tool["REPOSITORY_CHECKS"] | {"docs/manabrew/PATCHES.md"}):
            revision = self.commit_path(path)
            chosen, bound = self.choose(self.plan("both", revision))
            self.assertEqual(chosen, candidate)
            self.assertEqual(bound["sourceCommit"], self.base)
        unknown = self.commit_path("scripts/new-build-input.py")
        self.assertNotEqual(self.choose(self.plan("both", unknown))[0], candidate)

    def test_profile_release_requires_exact_running_pair_and_reviewed_source(self):
        reviewed = self.commit_path("apps/manabrew/src/components/layout/AccountMenu.tsx")
        self.commit_path("apps/manabrew/ops/commonserver/prepare-forge-release.py")
        target = self.commit_path("apps/manabrew/ops/commonserver/reconcile-deck-release.py")
        relay = {"sourceCommit": self.base, "imageId": sync.QUALIFIED_RELAY}
        node = {"sourceCommit": sync.PROFILE_BASE, "imageId": sync.PROFILE_NATIVE}
        info = dict(sync.QUALIFIED_WEBIMAGE, sourceCommit=sync.PROFILE_BASE)
        live = {"nativeNodes": {"a": node}, "webBuildInfo": info}

        def allowed(commit):
            plan = dict(self.plan("both", commit), webImageSourceChanged=True, live=live)
            return sync.routine_compatible(self.source, commit, relay, self.tool, plan)

        with patch.object(sync, "RELAY_SOURCE", self.base), patch.object(sync, "PROFILE_RELEASE", reviewed):
            self.assertTrue(allowed(target))
            with patch.dict(relay, imageId="changed"):
                self.assertFalse(allowed(target))
            with patch.dict(info, forgeWebImageSha256="changed"):
                self.assertFalse(allowed(target))
            with patch.dict(node, imageId="changed"):
                self.assertFalse(allowed(target))
            with patch.dict(node, sourceCommit="changed"):
                self.assertFalse(allowed(target))
            self.assertFalse(allowed(self.commit_path("apps/manabrew/src/protocol/game.ts")))

    def test_reviewed_combat_audit_limits_native_release(self):
        import hashlib
        path = self.source / sync.COMBAT_AUDIT
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("before")
        self.git("add", "--", sync.COMBAT_AUDIT)
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "before")
        baseline = self.git("rev-parse", "HEAD")
        target = self.commit_path(sync.COMBAT_AUDIT)
        relay = {"sourceCommit": self.base, "imageId": sync.QUALIFIED_RELAY}
        node = {"sourceCommit": sync.QUALIFIED_ENGINE, "imageId": sync.QUALIFIED_NATIVE}
        live = {"nativeNodes": {"a": node}, "webBuildInfo": dict(sync.QUALIFIED_WEBIMAGE)}

        def allowed(commit, components="both"):
            plan = dict(self.plan(components, commit), webImageSourceChanged=False, live=live)
            return sync.routine_compatible(self.source, commit, relay, self.tool, plan)

        pair = tuple(hashlib.sha256(x).hexdigest() for x in (b"before", b"changed"))
        with patch.object(sync, "RELAY_SOURCE", self.base), patch.object(sync, "REVIEWED_WEB", baseline):
            self.assertFalse(allowed(target))
            with patch.object(sync, "COMBAT_AUDIT_DIGESTS", pair):
                self.assertTrue(allowed(target))
                self.assertTrue(allowed(target, "native"))
                with patch.dict(node, imageId="unknown"):
                    self.assertFalse(allowed(target))
                self.assertFalse(allowed(self.commit_path("apps/manabrew/src/protocol/game.ts")))

    def test_reviewed_web_uses_exact_qualified_engines_and_rechecks_later_deltas(self):
        reviewed = self.commit_path("apps/manabrew/src/views/Lobby.tsx")
        target = self.commit_path("apps/manabrew/ops/commonserver/reconcile-deck-release.py")
        relay = {"sourceCommit": self.base, "imageId": sync.QUALIFIED_RELAY}
        node = {"sourceCommit": sync.QUALIFIED_ENGINE, "imageId": sync.QUALIFIED_NATIVE}
        info = dict(sync.QUALIFIED_WEBIMAGE)
        plan = dict(self.plan("web", target), webImageSourceChanged=False,
                    live={"nativeNodes": {"a": node, "b": node}, "webBuildInfo": info})

        def allowed(candidate, **overrides):
            return sync.routine_compatible(self.source, candidate, relay, self.tool,
                                           dict(plan, sourceCommit=candidate, **overrides))

        with patch.object(sync, "RELAY_SOURCE", self.base), patch.object(sync, "REVIEWED_WEB", reviewed):
            self.assertTrue(allowed(target))
            self.assertTrue(allowed(target, components="none"))
            self.assertFalse(allowed(target, components="both"))
            self.assertFalse(allowed(target, webImageSourceChanged=True))
            self.assertFalse(allowed(target, live=dict(plan["live"], nativeNodes={})))
            with patch.dict(relay, imageId="unknown"):
                self.assertFalse(allowed(target))
            with patch.dict(plan["live"]["nativeNodes"], b=dict(node, imageId="unknown")):
                self.assertFalse(allowed(target))
            for key in info.copy():
                with patch.dict(info, {key: "unknown"}):
                    self.assertFalse(allowed(target))
            with self.assertRaisesRegex(ValueError, "ancestor"):
                allowed(self.base)
            changed = self.commit_path("apps/manabrew/src/protocol/unreviewed.ts")
            self.assertFalse(allowed(changed))

    def test_web_release_non_runtime_inputs_are_exact(self):
        for path in (
                "LICENSE-DECK-CODE-MIT",
                "LICENSE.md",
                "docs/DECK_PLAY_LINKS.md",
                "docs/OBSERVABILITY.md",
                "docs/deck-code-vectors.json",
                "scripts/test-ipad-auto-upgrade.mjs",
                "scripts/test-ipad-deck-storage-quota.mjs",
                "scripts/test-ipad-preserve-local-art.mjs",
                "scripts/test-ipad-recovery-upgrade.mjs",
        ):
            self.assertEqual(self.tool["impact"]("apps/manabrew/" + path), set())
        for path in ("scripts/test-ipad-unknown.mjs", "docs/new-build-input.json"):
            self.assertIn("relay-review", self.tool["impact"]("apps/manabrew/" + path))

    def test_known_engine_build_inputs_are_not_relay_inputs(self):
        target = self.commit_path("apps/manabrew/forge-harness/src/test/java/Probe.java")
        target = self.commit_path("apps/manabrew/scripts/build-forge-wasm.sh")
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/self-hosted-node/Dockerfile")
        self.assertTrue(sync.routine_compatible(self.source, target,
                                               {"sourceCommit": self.base}, self.tool))
        target = self.commit_path("apps/manabrew/manabrew-rs/crates/manabrew-server/src/new.rs")
        self.assertFalse(sync.routine_compatible(self.source, target,
                                                {"sourceCommit": self.base}, self.tool))

    def test_nonancestor_cannot_authorize_reuse(self):
        branch = self.git("branch", "--show-current")
        self.git("checkout", "-qb", "unrelated")
        other = self.commit_path("docs/other.txt")
        self.git("checkout", "-q", branch)
        target = self.commit_path("docs/target.txt")
        (self.candidates / (other + "-native")).mkdir()
        plan = self.plan("native", target)
        self.assertEqual(self.choose(plan), (self.candidates / (target + "-native"), plan))

    def test_equivalent_incomplete_candidate_is_retained_without_rebuild(self):
        candidate = self.prior("native")
        (candidate / "partial").write_text("evidence")
        target = self.commit_path("docs/ops.txt")
        plan = self.plan("native", target)
        self.tool.update(plan_live=lambda *args: plan, live_snapshot=lambda _: {},
                         prepare=lambda *args: self.fail("Incomplete candidate must not rebuild"))
        with patch.object(sync, "forge_tool", return_value=self.tool):
            with self.assertRaisesRegex(RuntimeError, "Incomplete Forge candidate"):
                sync.prepare_forge_candidate(self.root, self.source, target, True)
        self.assertEqual((candidate / "partial").read_text(), "evidence")

    def test_disappearing_equivalent_candidate_does_not_build_under_old_identity(self):
        candidate = self.prior("native")
        target = self.commit_path("docs/ops.txt")
        plan = self.plan("native", target)
        selected, binding = self.choose(plan)
        candidate.rmdir()
        self.tool.update(plan_live=lambda *args: plan, live_snapshot=lambda _: {},
                         prepare=lambda *args: self.fail("Disappearing candidate must not rebuild"))
        with patch.object(sync, "forge_tool", return_value=self.tool), \
                patch.object(sync, "compatible_candidate", return_value=(selected, binding)):
            with self.assertRaisesRegex(RuntimeError, "Invalid Forge candidate"):
                sync.prepare_forge_candidate(self.root, self.source, target, True)

    def test_timer_reuses_verified_equivalent_record_without_relabeling(self):
        candidate = self.prior("native")
        prior = self.plan("native", self.base)
        result = {"status": "built", "candidate": str(candidate),
                  "sourceCommit": self.base, "sourceTree": prior["sourceTree"],
                  "nativeImageId": "sha256:" + "b" * 64}
        (candidate / "prepared.json").write_text(json.dumps(result))
        target = self.commit_path("apps/manabrew/ops/commonserver/reconcile-deck-release.py")
        plan = self.plan("native", target)
        checked = []
        def verify(container, iid, commit, tree):
            checked.append((container, iid, commit, tree))
            return iid
        self.tool.update(plan_live=lambda *args: plan, live_snapshot=lambda _: {},
                         verify_native_image=verify,
                         prepare=lambda *args: self.fail("Equivalent candidate must not rebuild"))
        with patch.object(sync, "forge_tool", return_value=self.tool):
            observed = sync.prepare_forge_candidate(self.root, self.source, target, True)
        self.assertTrue(observed["reused"])
        self.assertEqual(observed["sourceCommit"], target)
        self.assertEqual(observed["candidateSourceCommit"], self.base)
        self.assertEqual(checked, [("podman", result["nativeImageId"], self.base, prior["sourceTree"])])
        self.assertEqual(json.loads((candidate / "prepared.json").read_text()), result)


class ForgeWebInventoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.candidate = self.root / "candidate"
        self.dist = self.candidate / "source/apps/manabrew/dist"
        self.dist.mkdir(parents=True)
        for name in ("index.html", "config.js", "offline-sw.js", "offline-setup.html",
                     "manifest.webmanifest", "app.js"):
            (self.dist / name).write_bytes(b"fixture")
        subprocess.run(["node", str(sync.SCRIPTS / "generate-offline-assets.mjs"),
                        str(self.dist)], check=True, stdout=subprocess.DEVNULL)
        manifest = (self.dist / "offline-assets.json").read_bytes()
        self.result = {"status": "built", "candidate": str(self.candidate),
                       "sourceCommit": REV, "sourceTree": "a" * 40,
                       "webDist": str(self.dist), "webVersion": json.loads(manifest)["version"],
                       "webManifestSha256": sync.sha(manifest), "webBuildInfoSha256": "b" * 64}
        self.plan = {"components": "web", "sourceCommit": REV, "sourceTree": "a" * 40}
        self.tool = {"reusable_webimage": lambda *args: True}

    def verify(self):
        sync.verify_prepared_forge(self.candidate, self.result, self.plan, self.tool)

    def test_complete_web_candidate_is_reusable(self):
        self.verify()

    def test_missing_manifest_asset_is_rejected(self):
        (self.dist / "index.html").unlink()
        with self.assertRaises(RuntimeError):
            self.verify()

    def test_changed_manifest_asset_is_rejected_even_with_same_size(self):
        (self.dist / "app.js").write_bytes(b"changed")
        with self.assertRaises(RuntimeError):
            self.verify()

    def test_symlink_asset_is_rejected_even_with_matching_bytes(self):
        asset = self.dist / "app.js"
        outside = self.root / "outside.js"
        asset.rename(outside)
        asset.symlink_to(outside)
        with self.assertRaises(RuntimeError):
            self.verify()


class ForgeDeliveryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.source = self.root / "source"
        self.candidate = self.root / "forge-candidates" / (REV + "-both")
        self.candidate.mkdir(parents=True)
        self.new_image = "sha256:" + "b" * 64
        self.old_image = "sha256:" + "c" * 64
        self.relay = {"imageId": "sha256:" + "d" * 64, "sourceCommit": REV}
        self.live = {"webVersion": OLD, "webManifestSha256": OLD_STATE[1],
                     "nativeNodes": {"host": {"imageId": self.old_image}}}
        self.published = {"webVersion": NEW, "webManifestSha256": NEW_STATE[1],
                          "nativeNodes": {"host": {"imageId": self.new_image}}}
        self.result = {"sourceCommit": REV, "sourceTree": "a" * 40,
                       "candidate": str(self.candidate), "nativeImageId": self.new_image}
        (self.candidate / "prepared.json").write_text(json.dumps(self.result))
        stage = self.candidate / "commonserver-stage"
        (stage / "dist").mkdir(parents=True)
        (stage / "dist/personal-decks.json").write_bytes(b"fixture")
        self.stage = stage
        self.prepared = {"status": "prepared", "components": "both",
                         "candidate": str(self.candidate), "sourceCommit": REV,
                         "candidateSourceCommit": REV, "candidateSourceTree": "a" * 40}
        self.plan = {"components": "both", "sourceCommit": REV, "sourceTree": "a" * 40}
        from unittest.mock import Mock
        self.live_snapshot = Mock(side_effect=[self.live, self.live, self.published])
        self.tool = {"live_snapshot": self.live_snapshot,
                     "plan_live": lambda *args: self.plan}
        for name, value in {
            "forge_tool": self.tool, "relay_identity": self.relay,
            "routine_compatible": True, "verify_prepared_forge": None,
            "snapshot": (REV, NEW_HASHES),
            "prepare_forge_web": (stage, NEW, NEW_STATE[1]),
            "web_qualification": {}, "native_qualification": {},
            "stage_native": None, "stage_forge_web": None, "busy_hint": False,
            "refresh_release_source": (REV, NEW_HASHES), "activate_prepared": True,
        }.items():
            ctx = patch.object(sync, name, return_value=value)
            setattr(self, name, ctx.start())
            self.addCleanup(ctx.stop)

    def deliver(self):
        return sync.deliver_forge(self.root, self.source, REV, self.prepared)

    def test_exact_qualification_transfer_activation_and_readback(self):
        answer = self.deliver()
        self.assertEqual(answer["status"], "activated")
        self.assertEqual(answer["activation"], "verified")
        self.native_qualification.assert_called_once_with(
            self.candidate, self.result, self.relay, self.tool, b"fixture")
        self.web_qualification.assert_called_once_with(
            self.stage, NEW, NEW_STATE[1], self.candidate, self.result, NEW_HASHES)
        self.stage_native.assert_called_once_with(self.result, self.tool)
        self.stage_forge_web.assert_called_once_with(self.stage, NEW, NEW_STATE[1])
        self.activate_prepared.assert_called_once_with(
            "both", self.result, self.live, self.relay, NEW, NEW_STATE[1])
        self.assertFalse((self.candidate / "activation-attempt.json").exists())

    def test_activation_transmits_original_native_and_independent_web_identities(self):
        result = {**self.result, "nativeSourceCommit": "e" * 40, "nativeSourceTree": "f" * 40}
        # Test the real helper rather than the delivery fixture's mock.
        import runpy
        actual = runpy.run_path(str(Path(sync.__file__)))["activate_prepared"]
        from unittest.mock import Mock
        remote = Mock(return_value=b"NATIVE_FORGE_ROLLOUT_PASS fixture\nWEB_ONLY_ROLLOUT_PASS fixture\n")
        actual.__globals__["remote"] = remote
        self.assertTrue(actual("both", result, self.live, self.relay, NEW, NEW_STATE[1]))
        args = remote.call_args.args
        for flag, expected in {
            "--native-source-commit": result["nativeSourceCommit"],
            "--native-source-tree": result["nativeSourceTree"],
            "--web-source-commit": result["sourceCommit"],
            "--web-source-tree": result["sourceTree"],
        }.items():
            self.assertEqual(args[args.index(flag) + 1], expected)
        remote.reset_mock()
        self.assertTrue(actual("native", result, self.live, self.relay, OLD, OLD_STATE[1]))
        self.assertNotIn("--web-source-commit", remote.call_args.args)
        self.assertNotIn("--web-source-tree", remote.call_args.args)

    def test_incompatible_relay_never_qualifies_or_activates(self):
        self.routine_compatible.return_value = False
        self.assertEqual(self.deliver()["reason"], "relay compatibility review required")
        self.native_qualification.assert_not_called()
        self.stage_native.assert_not_called()
        self.activate_prepared.assert_not_called()

    def test_busy_can_prepare_but_never_activates(self):
        self.busy_hint.return_value = True
        self.assertEqual(self.deliver()["reason"], "connected seats")
        self.stage_native.assert_called_once()
        self.activate_prepared.assert_not_called()

    def test_source_advance_during_transfer_defers(self):
        self.refresh_release_source.return_value = ("e" * 40, NEW_HASHES)
        self.assertEqual(self.deliver()["reason"], "Main changed")
        self.activate_prepared.assert_not_called()

    def test_live_drift_during_transfer_defers(self):
        self.live_snapshot.side_effect = [self.live, self.published]
        self.assertEqual(self.deliver()["reason"], "live base changed")
        self.activate_prepared.assert_not_called()

    def test_web_game_qualification_failure_stops_transfer(self):
        self.web_qualification.side_effect = RuntimeError("game failure")
        with self.assertRaisesRegex(RuntimeError, "game failure"):
            self.deliver()
        self.native_qualification.assert_not_called()
        self.stage_native.assert_not_called()
        self.stage_forge_web.assert_not_called()
        self.activate_prepared.assert_not_called()

    def test_explicit_idle_refusal_clears_attempt_for_later_safe_retry(self):
        self.live_snapshot.side_effect = [self.live, self.live, self.live]
        self.activate_prepared.return_value = False
        self.assertEqual(self.deliver()["reason"], "remote activation refused")
        self.assertFalse((self.candidate / "activation-attempt.json").exists())

    def test_failed_or_unknown_activation_is_never_blindly_retried(self):
        self.activate_prepared.side_effect = RuntimeError("lost remote outcome")
        with self.assertRaisesRegex(RuntimeError, "lost remote outcome"):
            self.deliver()
        self.assertTrue((self.candidate / "activation-attempt.json").is_file())
        self.live_snapshot.side_effect = [self.live]
        with self.assertRaisesRegex(RuntimeError, "Previous activation unresolved"):
            self.deliver()
        self.activate_prepared.assert_called_once()

    def test_older_unresolved_activation_blocks_new_candidate_and_deck_changes(self):
        older = self.candidate.parent / ("e" * 40 + "-both")
        older.mkdir()
        (older / "activation-attempt.json").write_text("{}")
        with self.assertRaisesRegex(RuntimeError, "Previous activation unresolved"):
            self.deliver()
        with patch.object(sync, "reconcile") as decks:
            with self.assertRaisesRegex(RuntimeError, "Previous activation unresolved"):
                sync.reconcile_release(self.root, True, activate_forge=True)
            decks.assert_not_called()
        self.activate_prepared.assert_not_called()
        self.stage_native.assert_not_called()

    def test_success_without_exact_native_readback_is_not_success(self):
        self.live_snapshot.side_effect = [
            self.live, self.live, {**self.published, "nativeNodes": self.live["nativeNodes"]}]
        with self.assertRaisesRegex(RuntimeError, "Activated native identity"):
            self.deliver()
        self.assertTrue((self.candidate / "activation-attempt.json").exists())

    def test_web_only_does_not_transfer_or_change_native(self):
        self.plan["components"] = self.prepared["components"] = "web"
        self.live_snapshot.side_effect = [
            self.live, self.live, {**self.published, "nativeNodes": self.live["nativeNodes"]}]
        self.assertEqual(self.deliver()["status"], "activated")
        self.native_qualification.assert_not_called()
        self.stage_native.assert_not_called()

    def pending_activation(self):
        attempt = self.candidate / "activation-attempt.json"
        attempt.write_text(json.dumps({
            "sourceCommit": REV, "components": "both",
            "baseWebVersion": OLD, "baseWebManifest": OLD_STATE[1],
            "baseNativeImages": [self.old_image], "baseNativeNodes": {"host": self.old_image},
            "relayImage": self.relay["imageId"], "targetWebVersion": NEW,
            "targetWebManifest": NEW_STATE[1], "targetNativeImage": self.new_image}))
        return attempt

    def test_recovery_checks_remote_before_requiring_live_inventory(self):
        self.live_snapshot.side_effect = AssertionError("Premature live snapshot")
        with patch.object(sync, "remote", return_value=b"RELEASE_RECOVERY rolled-back-native") as call:
            self.assertEqual(sync.recover_forge(self.root),
                             {"status": "recovered", "remote": "rolled-back-native"})
            self.assertEqual(call.call_args.args[-1], "--recover")
            self.live_snapshot.assert_not_called()

    def test_recovered_target_is_verified_and_original_attempt_retained(self):
        attempt = self.pending_activation()
        self.live_snapshot.side_effect = [self.published]
        with patch.object(sync, "remote", side_effect=[
                b"RELEASE_RECOVERY completed-web", b"true", b'{"status":"ok","rooms":4}']):
            self.assertEqual(sync.recover_forge(self.root)["activation"], "verified")
        self.assertFalse(attempt.exists())
        self.assertTrue(attempt.with_name("activation-recovered.json").is_file())

    def test_rolled_back_target_is_not_retried_on_unchanged_input(self):
        attempt = self.pending_activation()
        self.live_snapshot.side_effect = [self.live, self.live]
        with patch.object(sync, "remote", side_effect=[
                b"RELEASE_RECOVERY rolled-back-native", b"true", b'{"status":"ok","rooms":4}']):
            self.assertEqual(sync.recover_forge(self.root)["activation"], "rolled-back-or-partial")
        self.assertFalse(attempt.exists())
        self.assertTrue(attempt.with_name("activation-failed.json").is_file())
        self.assertEqual(self.deliver()["reason"], "previous activation failed; inspect cause before retry")
        self.activate_prepared.assert_not_called()

    def test_recovery_unrelated_live_identity_preserves_unresolved_attempt(self):
        attempt = self.pending_activation()
        self.live_snapshot.side_effect = [{**self.live, "webManifestSha256": "0" * 64}]
        with patch.object(sync, "remote", side_effect=[
                b"RELEASE_RECOVERY none", b"true", b'{"status":"ok","rooms":4}']):
            with self.assertRaisesRegex(RuntimeError, "matches neither"):
                sync.recover_forge(self.root)
        self.assertTrue(attempt.exists())

    def test_candidate_qualification_is_cached_only_for_same_exact_inputs(self):
        count = []
        def check():
            count.append(True)
            return {"passed": 1}
        for x in (1, 1, 2):
            self.assertEqual(sync.qualification(self.candidate, "web", {"input": x}, check),
                             {"passed": 1})
        self.assertEqual(len(count), 2)

    def test_failed_qualification_is_not_repeated_for_same_inputs(self):
        def fail():
            raise RuntimeError("test failed")
        with self.assertRaisesRegex(RuntimeError, "test failed"):
            sync.qualification(self.candidate, "native", {"input": 1}, fail)
        with self.assertRaisesRegex(RuntimeError, "no blind retry"):
            sync.qualification(self.candidate, "native", {"input": 1},
                               lambda: self.fail("unexpected repeated qualification"))


class WebQualificationBindingTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.candidate = Path(temp.name)
        self.source = self.candidate / "source"
        self.source.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.deck = self.source / "decks/example/current.txt"
        self.deck.parent.mkdir(parents=True)
        self.deck.write_text("fixture deck\n")
        self.git("add", ".")
        self.git("commit", "-qm", "deck")
        self.deck_revision = self.git("rev-parse", "HEAD")
        (self.source / "ui.ts").write_text("ui-only")
        self.git("add", ".")
        self.git("commit", "-qm", "ui")
        self.revision, self.hashes = sync.snapshot(self.source)
        self.stage = self.candidate / "stage"
        self.dist = self.stage / "dist"
        self.dist.mkdir(parents=True)
        self.export()

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.source), *args],
                                       text=True).strip()

    def export(self, revision=None):
        data = {"revision": revision or self.deck_revision, "decks": [
            {"slug": slug, "sourceHash": digest} for slug, digest in self.hashes.items()]}
        payload = json.dumps(data).encode()
        (self.dist / "personal-decks.json").write_bytes(payload)
        manifest = {"version": NEW, "files": [
            {"url": "/personal-decks.json", "sha256": sync.sha(payload), "bytes": len(payload)}]}
        raw = json.dumps(manifest).encode()
        (self.dist / "offline-assets.json").write_bytes(raw)
        self.digest = sync.sha(raw)

    def binding(self):
        return sync.web_qualification_binding(
            self.stage, NEW, self.digest, self.candidate,
            {"sourceCommit": self.revision}, self.hashes)

    def test_ui_only_revision_preserves_actual_deck_origin(self):
        binding = self.binding()
        self.assertEqual(binding["deckRevision"], self.deck_revision)
        self.assertEqual(binding["sourceCommit"], self.revision)
        self.assertNotEqual(binding["deckRevision"], binding["sourceCommit"])
        self.assertEqual(binding["deckSha256"],
                         sync.sha((self.dist / "personal-decks.json").read_bytes()))

    def test_changed_deck_since_export_is_rejected(self):
        self.deck.write_text("changed deck\n")
        self.git("add", ".")
        self.git("commit", "-qm", "deck drift")
        self.revision, self.hashes = sync.snapshot(self.source)
        self.export()
        with self.assertRaises(subprocess.CalledProcessError):
            self.binding()

    def test_tampered_export_is_rejected(self):
        (self.dist / "personal-decks.json").write_text("{}")
        with self.assertRaisesRegex(RuntimeError, "differs from qualification manifest"):
            self.binding()

    def test_unknown_export_revision_is_rejected(self):
        self.export("0" * 40)
        with self.assertRaises(subprocess.CalledProcessError):
            self.binding()


class LiveStateTests(unittest.TestCase):
    def test_payload_is_hash_bound_to_manifest(self):
        payload = json.dumps({"decks": [{"slug": "deck", "sourceHash": "4" * 64}]}).encode()
        manifest = json.dumps({"version": OLD, "files": [
            {"url": "/personal-decks.json", "bytes": len(payload),
             "sha256": hashlib.sha256(payload).hexdigest()}]}).encode()
        with patch.object(sync, "remote", side_effect=[manifest, payload]):
            self.assertEqual(sync.live_state(), (OLD, hashlib.sha256(manifest).hexdigest(), OLD_HASHES))
        with patch.object(sync, "remote", side_effect=[manifest, payload + b" "]):
            with self.assertRaisesRegex(RuntimeError, "does not match manifest"):
                sync.live_state()

    def test_busy_hint_only_uses_positive_connected_seat_counts(self):
        for value, expected in ((b'manabrew_relay_connections{kind="human"} 0\\n'
                                 b'manabrew_relay_connections{kind="bot"} 0', False),
                                (b'manabrew_relay_connections{kind="human"} 1', True),
                                (b'manabrew_relay_connections{kind="bot"} 3', True),
                                (b'manabrew_relay_connections{kind="other"} 5', False)):
            with self.subTest(value=value), patch.object(sync, "remote", return_value=value):
                self.assertEqual(sync.busy_hint(), expected)

    def test_activation_distinguishes_explicit_deferral_from_unknown_failure(self):
        for stderr in (b"WEB_RELEASE_STOPPED: Connected human or bot; no activation",
                       b"WEB_RELEASE_STOPPED: Deck-only base version is no longer active"):
            error = subprocess.CalledProcessError(1, ["ssh"], stderr=stderr)
            with patch.object(sync, "remote", side_effect=error):
                self.assertFalse(sync.activate(NEW, NEW_STATE[1], OLD))
        error = subprocess.CalledProcessError(1, ["ssh"], stderr=b"connection lost")
        with patch.object(sync, "remote", side_effect=error):
            with self.assertRaises(subprocess.CalledProcessError):
                sync.activate(NEW, NEW_STATE[1], OLD)

    def test_worker_origin_is_isolated_and_serves_real_assets(self):
        with tempfile.TemporaryDirectory() as temp:
            dist = Path(temp)
            (dist / "offline-setup.html").write_text("real installer should not execute")
            (dist / "asset.wasm").write_bytes(b"fixture")
            with sync.worker_origin(dist) as origin:
                with urlopen(origin + "/offline-setup.html", timeout=5) as response:
                    self.assertIn(b"Forge deck matrix", response.read())
                    self.assertEqual(response.headers["Cross-Origin-Opener-Policy"], "same-origin")
                    self.assertEqual(response.headers["Cross-Origin-Embedder-Policy"], "require-corp")
                with urlopen(origin + "/asset.wasm", timeout=5) as response:
                    self.assertEqual(response.read(), b"fixture")


if __name__ == "__main__":
    unittest.main()
