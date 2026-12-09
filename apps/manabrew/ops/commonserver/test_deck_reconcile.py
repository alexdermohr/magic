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
