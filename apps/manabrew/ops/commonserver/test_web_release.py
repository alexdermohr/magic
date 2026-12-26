import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    "web_release", Path(__file__).with_name("activate-web-release.py"))
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)

OLD = "1" * 20
NEW = "2" * 20


def make_release(root, version):
    path = root / "releases" / version
    dist = path / "dist"
    dist.mkdir(parents=True)
    (path / "Caddyfile").write_text("unchanged")
    entries = []
    for name in ("index.html", "config.js", "offline-sw.js", "offline-setup.html",
                 "manifest.webmanifest", "personal-decks.json"):
        data = b"unchanged" if name == "config.js" else version.encode()
        (dist / name).write_bytes(data)
        entries.append({"url": "/" + name, "bytes": len(data),
                        "sha256": hashlib.sha256(data).hexdigest()})
    manifest = dist / "offline-assets.json"
    manifest.write_text(json.dumps({"version": version, "files": entries,
                                    "totalBytes": sum(e["bytes"] for e in entries)}))
    (dist / "offline-version.json").write_text(json.dumps({"version": version}))
    return path, release.digest(manifest)


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.old, self.old_sha = make_release(self.root, OLD)
        self.new, self.sha = make_release(self.root, NEW)

    def test_completed_diagnostics_are_not_recovery_state(self):
        node = release.FORGE_NODES[0]
        folder = self.root / ("recovery-" + node.removeprefix(release.FORGE_NODE_PREFIX))
        folder.mkdir(mode=0o700)
        # Model the production uid/gid even on runners with a different login.
        real_stat = Path.stat

        def owned(path, *args, **kwargs):
            st = real_stat(path, *args, **kwargs)
            if folder in path.parents or path == folder:
                return os.stat_result((*st[:4], 1000, 1000, *st[6:]))
            return st

        owner = patch.object(Path, "stat", owned)
        owner.start()
        self.addCleanup(owner.stop)
        # Older pathlib versions implement lstat directly via os.lstat.
        link_owner = patch.object(Path, "lstat", lambda path: owned(path, follow_symlinks=False))
        link_owner.start()
        self.addCleanup(link_owner.stop)
        identity = folder / "host.identity"
        identity.write_bytes(b"identity")
        identity.chmod(0o600)
        audit = folder / "decision-audit-v1"
        audit.mkdir(mode=0o700)
        game, segment = OLD[:8] + "-1111-4111-8111-" + OLD[:12], NEW[:8] + "-2222-4222-8222-" + NEW[:12]
        archive = audit / f"audit-{game}_{segment}.jsonl"
        header = dict(schema=1, game_id=game, segment=segment, archive_complete=True, records=1)
        archive.write_text(json.dumps(header) + "\n{}\n")
        archive.chmod(0o600)
        with patch.object(release, "docker", return_value="PID COMMAND\n1 node"):
            self.assertEqual(release.host_identity(self.root, node, True), release.digest(identity))
        self.assertTrue(archive.exists())
        retired = folder / f"{game}.journal"
        retired.write_bytes(b"journal")
        with self.assertRaises(RuntimeError):
            release.host_identity(self.root, node, False)
        retired.chmod(0o600)
        with patch.object(release, "docker", return_value="PID COMMAND\n1 node") as docker:
            self.assertEqual(release.host_identity(self.root, node, True), release.digest(identity))
            docker.assert_called_once_with("top", node, "-eo", "pid,comm")
        self.assertTrue(retired.exists())
        for unexpected in [folder / "retained.journal", folder / "unknown", audit / "partial.tmp"]:
            unexpected.touch()
            with self.assertRaises(RuntimeError):
                release.host_identity(self.root, node, False)
            unexpected.unlink()
        archive.write_text(json.dumps(dict(header, archive_complete=False)) + "\n")
        with self.assertRaises(RuntimeError):
            release.host_identity(self.root, node, False)
        archive.unlink()
        archive.symlink_to(identity)
        with self.assertRaises(RuntimeError):
            release.host_identity(self.root, node, False)
        archive.unlink()
        audit.rmdir()
        audit.symlink_to(self.root)
        with self.assertRaises(RuntimeError):
            release.host_identity(self.root, node, False)

    def pending_web(self):
        release.begin_recovery(self.root, {"kind": "web", "oldId": "old",
            "oldVersion": OLD, "oldManifest": self.old_sha, "targetVersion": NEW,
            "targetManifest": self.sha, "image": "sha256:image"})

    def test_hard_interruption_after_web_rename_restores_old_release(self):
        containers, _, candidate, backup = self.fixture()
        self.pending_web()
        release.docker("create", "--name", candidate)
        release.docker("stop", "old")
        release.docker("rename", "old", backup)
        release.docker("rename", "new", release.WEB)
        # Re-enter as a new invocation: no in-memory exception or finally path.
        self.assertEqual(release.recover_release(self.root), "rolled-back-web")
        self.assertEqual(containers["old"]["Name"], "/" + release.WEB)
        self.assertTrue(containers["old"]["State"]["Running"])
        self.assertEqual(containers["new"]["Name"], "/" + candidate)
        self.assertFalse(containers["new"]["State"]["Running"])
        self.assertEqual(release.recover_release(self.root), "none")

    def test_hard_interruption_after_healthy_web_start_keeps_target(self):
        containers, events, candidate, backup = self.fixture()
        self.pending_web()
        release.docker("create", "--name", candidate)
        release.docker("stop", "old")
        release.docker("rename", "old", backup)
        release.docker("rename", "new", release.WEB)
        release.docker("start", "new")
        before = list(events)
        self.assertEqual(release.recover_release(self.root), "completed-web")
        self.assertEqual(events, before)
        self.assertEqual(containers["new"]["Name"], "/" + release.WEB)
        self.assertTrue(containers["new"]["State"]["Running"])
        self.assertEqual(release.recover_release(self.root), "none")

    def test_corrupt_target_web_can_still_roll_back(self):
        containers, _, candidate, backup = self.fixture()
        self.pending_web()
        release.docker("create", "--name", candidate)
        release.docker("stop", "old")
        release.docker("rename", "old", backup)
        release.docker("rename", "new", release.WEB)
        release.docker("start", "new")
        (self.new / "dist/index.html").write_bytes(b"corrupt")
        self.assertEqual(release.recover_release(self.root), "rolled-back-web")
        self.assertTrue(containers["old"]["State"]["Running"])
        self.assertFalse(containers["new"]["State"]["Running"])

    def test_web_recovery_never_touches_unrelated_container(self):
        containers, events, candidate, _ = self.fixture()
        self.pending_web()
        release.docker("create", "--name", candidate)
        containers["new"]["Image"] = "sha256:unrelated"
        before = list(events)
        with self.assertRaisesRegex(RuntimeError, "Web image changed"):
            release.recover_release(self.root)
        self.assertEqual(events, before)
        self.assertIsNotNone(release.read_recovery(self.root))

    def test_hash_and_complete_manifest(self):
        self.assertEqual(release.verify_release(self.root, NEW, self.sha), self.new)
        (self.new / "dist/index.html").write_bytes(b"corrupt")
        with self.assertRaisesRegex(RuntimeError, "Asset digest or size mismatch"):
            release.verify_release(self.root, NEW, self.sha)

    def test_manifest_digest(self):
        with self.assertRaisesRegex(RuntimeError, "Manifest digest mismatch"):
            release.verify_release(self.root, NEW, "0" * 64)

    def test_duplicate_and_escape(self):
        manifest = self.new / "dist/offline-assets.json"
        original = json.loads(manifest.read_text())
        for url in ("/../Caddyfile", "/index.html", "//etc/passwd"):
            with self.subTest(url=url):
                data = copy.deepcopy(original)
                entry = dict(data["files"][0], url=url)
                data["files"].append(entry)
                data["totalBytes"] += entry["bytes"]
                manifest.write_text(json.dumps(data))
                with self.assertRaisesRegex(RuntimeError, "Invalid or duplicate"):
                    release.verify_release(self.root, NEW, release.digest(manifest))

    def test_symlink(self):
        path = self.new / "dist/index.html"
        path.unlink()
        path.symlink_to(self.old / "dist/index.html")
        with self.assertRaisesRegex(RuntimeError, "Not a regular release file"):
            release.verify_release(self.root, NEW, self.sha)

    def fixture(self):
        containers = {}
        events = []
        candidate = release.WEB + "-candidate-" + NEW
        backup = release.WEB + "-rollback-" + OLD

        def container(cid, name, path, running):
            return {"Id": cid, "Name": "/" + name, "Image": "sha256:image",
                    "State": {"Running": running, "Status": "running" if running else "created"},
                    "HostConfig": {"Binds": release.binds(path), "NetworkMode": "bridge"},
                    "Config": {"Hostname": cid, "Env": ["FIXTURE=1"]},
                    "Mounts": [{"Source": str(path / src), "Destination": dest,
                                "Type": "bind", "RW": False}
                               for src, dest in (("dist", "/srv/manabrew"),
                                                 ("Caddyfile", "/etc/caddy/Caddyfile"))]}

        containers["old"] = container("old", release.WEB, self.old, True)

        def inspect(name):
            found = [v for k, v in containers.items() if k == name or v["Name"] == "/" + name]
            if len(found) != 1:
                raise RuntimeError("Unknown or ambiguous container")
            return copy.deepcopy(found[0])

        def docker(*args):
            events.append(args)
            op = args[0]
            if op == "create":
                containers["new"] = container("new", candidate, self.new, False)
                return "new"
            cid = args[-1] if op == "stop" else args[1]
            d = containers[cid]
            if op == "rename":
                if any(c["Name"] == "/" + args[2] for c in containers.values()):
                    raise RuntimeError("Name in use")
                d["Name"] = "/" + args[2]
            elif op == "start":
                d["State"].update(Running=True, Status="running")
            elif op == "stop":
                d["State"].update(Running=False, Status="exited")
            elif op == "rm":
                del containers[cid]
            else:
                raise AssertionError(args)
            return cid

        def names():
            return {v["Name"][1:] for v in containers.values()}

        for name, value in {
            "docker": docker, "inspect": inspect, "names": names,
            "live_version": lambda: OLD, "verify_live": lambda *_: None,
            "idle": lambda: None, "relay_health": lambda: {"status": "ok", "rooms": 4},
            "protected_snapshot": lambda: ("unchanged",), "wait_live": lambda *_: None,
        }.items():
            p = patch.object(release, name, value)
            p.start()
            self.addCleanup(p.stop)
        return containers, events, candidate, backup

    def test_dry_run_and_current_noop(self):
        _, events, _, _ = self.fixture()
        release.activate(self.root, NEW, self.sha)
        release.activate(self.root, OLD, self.old_sha, apply=True)
        self.assertEqual(events, [])

    def test_deck_only_refuses_stale_base_without_mutation(self):
        _, events, _, _ = self.fixture()
        with self.assertRaisesRegex(RuntimeError, "base version is no longer active"):
            release.activate(self.root, NEW, self.sha, apply=True, deck_only_from="3" * 20)
        self.assertEqual(events, [])

    def test_deck_only_refuses_static_changes_without_mutation(self):
        _, events, _, _ = self.fixture()
        with self.assertRaisesRegex(RuntimeError, "changed a non-deck asset"):
            release.activate(self.root, NEW, self.sha, apply=True, deck_only_from=OLD)
        self.assertEqual(events, [])

    def test_deck_only_accepts_identical_static_assets(self):
        _, events, _, _ = self.fixture()
        for filename in ("index.html", "config.js", "offline-sw.js", "offline-setup.html",
                         "manifest.webmanifest"):
            (self.new / "dist" / filename).write_bytes((self.old / "dist" / filename).read_bytes())
        manifest = self.new / "dist/offline-assets.json"
        data = json.loads((self.old / "dist/offline-assets.json").read_text())
        data["version"] = NEW
        deck = self.new / "dist/personal-decks.json"
        deck.write_bytes(b'{"decks":[]}')
        entry = next(e for e in data["files"] if e["url"] == "/personal-decks.json")
        data["totalBytes"] += deck.stat().st_size - entry["bytes"]
        entry.update(bytes=deck.stat().st_size, sha256=release.digest(deck))
        manifest.write_text(json.dumps(data))
        release.activate(self.root, NEW, release.digest(manifest), apply=True, deck_only_from=OLD)
        self.assertEqual([e[0] for e in events], ["create", "stop", "rename", "rename", "start"])

    def test_deck_only_refuses_missing_deck_payload(self):
        _, events, _, _ = self.fixture()
        manifest = self.new / "dist/offline-assets.json"
        data = json.loads(manifest.read_text())
        entry = next(e for e in data["files"] if e["url"] == "/personal-decks.json")
        data["files"].remove(entry)
        data["totalBytes"] -= entry["bytes"]
        (self.new / "dist/personal-decks.json").unlink()
        manifest.write_text(json.dumps(data))
        with self.assertRaisesRegex(RuntimeError, "missing deck payload"):
            release.activate(self.root, NEW, release.digest(manifest), apply=True, deck_only_from=OLD)
        self.assertEqual(events, [])

    def test_busy_refuses_without_mutation(self):
        _, events, _, _ = self.fixture()
        with patch.object(release, "idle", side_effect=RuntimeError("busy")):
            with self.assertRaisesRegex(RuntimeError, "busy"):
                release.activate(self.root, NEW, self.sha, apply=True)
        self.assertEqual(events, [])

    def test_web_engine_only_activation_requires_exact_base_and_empty_rooms(self):
        _, events, _, _ = self.fixture()
        with patch.object(release, "empty_games", return_value=None), \
                patch.object(release, "empty_authority", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "base version changed"):
                release.activate_web_from(self.root, NEW, self.sha, "3" * 20,
                                          self.old_sha, True)
            with self.assertRaisesRegex(RuntimeError, "base manifest changed"):
                release.activate_web_from(self.root, NEW, self.sha, OLD, "0" * 64, True)
        self.assertEqual(events, [])
        with patch.object(release, "empty_games", side_effect=RuntimeError("Retained game")), \
                patch.object(release, "empty_authority", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "Retained game"):
                release.activate_web_from(self.root, NEW, self.sha, OLD, self.old_sha, True)
        self.assertEqual(events, [])
        with patch.object(release, "empty_games", return_value=None), \
                patch.object(release, "empty_authority", return_value=None):
            release.activate_web_from(self.root, NEW, self.sha, OLD, self.old_sha, True)
        self.assertEqual([e[0] for e in events], ["create", "stop", "rename", "rename", "start"])


    def test_config_changed_refuses_without_mutation(self):
        _, events, _, _ = self.fixture()
        (self.new / "Caddyfile").write_text("different")
        with self.assertRaisesRegex(RuntimeError, "Runtime configuration changed"):
            release.activate(self.root, NEW, self.sha, apply=True)
        self.assertEqual(events, [])

    def test_oom_default_normalization_is_narrow(self):
        old = {"Image": "sha256:image", "HostConfig": {"OomKillDisable": None, "Memory": 0},
               "Config": {"Hostname": "old"}}
        new = copy.deepcopy(old)
        new["HostConfig"]["OomKillDisable"] = False
        release.same_config(old, new)
        new["HostConfig"]["OomKillDisable"] = True
        with self.assertRaisesRegex(RuntimeError, "Unexpected OOM-kill policy"):
            release.same_config(old, new)
        new["HostConfig"]["OomKillDisable"] = False
        new["HostConfig"]["Memory"] = 1
        with self.assertRaisesRegex(RuntimeError, "Unexpected HostConfig change"):
            release.same_config(old, new)

    def test_candidate_config_drift_removes_only_candidate(self):
        containers, events, _, _ = self.fixture()
        with patch.object(release, "same_config", side_effect=RuntimeError("config drift")):
            with self.assertRaisesRegex(RuntimeError, "config drift"):
                release.activate(self.root, NEW, self.sha, apply=True)
        self.assertEqual([e[0] for e in events], ["create", "rm"])
        self.assertEqual(set(containers), {"old"})
        self.assertTrue(containers["old"]["State"]["Running"])

    def test_activation_preserves_previous_container(self):
        containers, events, _, backup = self.fixture()
        release.activate(self.root, NEW, self.sha, apply=True)
        self.assertEqual([e[0] for e in events], ["create", "stop", "rename", "rename", "start"])
        self.assertEqual(containers["old"]["Name"], "/" + backup)
        self.assertFalse(containers["old"]["State"]["Running"])
        self.assertEqual(containers["new"]["Name"], "/" + release.WEB)
        self.assertTrue(containers["new"]["State"]["Running"])

    def test_failed_live_check_restores_exact_old_container(self):
        containers, _, candidate, _ = self.fixture()
        with patch.object(release, "wait_live", side_effect=[RuntimeError("bad live"), None]) as wait:
            with self.assertRaisesRegex(RuntimeError, "bad live"):
                release.activate(self.root, NEW, self.sha, apply=True)
        self.assertEqual(wait.call_args_list[1].args, (OLD, self.old_sha))
        self.assertEqual(containers["old"]["Name"], "/" + release.WEB)
        self.assertTrue(containers["old"]["State"]["Running"])
        self.assertEqual(containers["new"]["Name"], "/" + candidate)
        self.assertFalse(containers["new"]["State"]["Running"])


class NativeReleaseTest(unittest.TestCase):
    OLD = "sha256:" + "1" * 64
    NEW = "sha256:" + "2" * 64
    RELAY_IMAGE = "sha256:" + "3" * 64
    COMMIT = "4" * 40
    TREE = "5" * 40
    OLD_REF = "localhost/old:qualified"
    NEW_REF = "localhost/manabrew-forge-candidate:" + COMMIT

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.path = self.root / "compose.yml"
        self.path.write_text("services:\n" + "".join(
            f"  node{i}:\n    image: {self.OLD_REF}\n"
            for i in range(len(release.FORGE_NODES))))
        self.original = self.path.read_bytes()
        self.replacement = self.original.replace(self.OLD_REF.encode(), self.NEW_REF.encode())
        self.containers = {}
        self.events = []
        self.failure = None
        self.busy_after_close = False
        for i, name in enumerate(release.FORGE_NODES):
            self.containers[name] = self.make_node(i, self.OLD_REF)
        self.containers[release.FRONTDOOR] = {
            "Id": "front", "Name": "/" + release.FRONTDOOR,
            "State": {"Running": True}, "HostConfig": {"NetworkMode": "host"}}
        self.bind("inspect", self.inspect)
        self.bind("docker", self.docker)
        self.bind("image_inspect", self.image_inspect)
        self.bind("compose_config", self.compose_config)
        self.bind("compose_up", self.compose_up)
        self.bind("host_identity", lambda *args: "retained-identity")
        self.bind("verify_relay_boundary", lambda _: ("same-relay", "same-start"))
        self.bind("empty_authority", lambda: None)
        self.real_empty_games = release.empty_games
        self.bind("empty_games", self.empty_games)
        self.bind("wait_empty", self.empty_games)
        self.bind("names", lambda: set(self.containers))

    def bind(self, name, value):
        ctx = patch.object(release, name, value)
        ctx.start()
        self.addCleanup(ctx.stop)

    def make_node(self, i, ref):
        name = release.FORGE_NODES[i]
        suffix = name.removeprefix("manabrew-commonserver-forge-")
        return {"Id": f"{i}-{ref}", "Name": "/" + name,
                "Image": self.OLD if ref == self.OLD_REF else self.NEW,
                "State": {"Running": True, "OOMKilled": False}, "RestartCount": 0,
                "Config": {"Image": ref, "User": "1000:1000",
                           "Env": ["SELF_HOSTED_NODE_FORGE_COLD_RECOVERY=1",
                                   "SELF_HOSTED_NODE_FORGE_RECOVERY_DIR=/recovery"],
                           "Labels": {"com.docker.compose.project.config_files": str(self.path),
                                      "com.docker.compose.project": "forge-test",
                                      "com.docker.compose.service": f"node{i}"}},
                "HostConfig": {"ReadonlyRootfs": True, "NetworkMode": "host",
                               "PortBindings": {}, "Memory": 2147483648,
                               "NanoCpus": 1000000000, "RestartPolicy": {"Name": "unless-stopped"}},
                "Mounts": [{"Type": "bind", "RW": True,
                            "Source": str(self.root / ("recovery-" + suffix)),
                            "Destination": "/recovery"}]}

    def inspect(self, value):
        matches = [c for name, c in self.containers.items()
                   if name == value or c["Id"] == value]
        if len(matches) != 1:
            raise RuntimeError("Unknown or ambiguous container")
        return copy.deepcopy(matches[0])

    def image_inspect(self, ref):
        return {"Id": self.NEW if ref == self.NEW_REF else self.OLD,
                "Config": {"Labels": {"org.opencontainers.image.revision": self.COMMIT,
                                      "net.commonthing.magic.source-tree": self.TREE},
                           "Entrypoint": ["self-hosted-node"],
                           "Env": ["SELF_HOSTED_NODE_ENGINE_BACKEND=forge"]}}

    def compose_config(self, path, project):
        self.assertEqual(project, "forge-test")
        refs = [line.strip().split("image: ", 1)[1]
                for line in path.read_text().splitlines() if line.strip().startswith("image: ")]
        return {"services": {f"node{i}": {"image": ref, "container_name": name,
                                         "user": "1000:1000", "read_only": True}
                             for i, (name, ref) in enumerate(zip(release.FORGE_NODES, refs))}}

    def empty_games(self, count=None):
        if self.busy_after_close and not self.containers[release.FRONTDOOR]["State"]["Running"]:
            raise RuntimeError("Connected human or bot; no activation")
        running = sum(self.containers[n]["State"]["Running"] for n in release.FORGE_NODES
                      if n in self.containers)
        if count is not None:
            self.assertEqual(running, count)

    def docker(self, *args):
        operation, cid = args[0], args[-1]
        self.assertIn(operation, ("start", "stop"))
        name = next(n for n, c in self.containers.items() if c["Id"] == cid)
        self.events.append((operation, name))
        if name != release.FRONTDOOR:
            self.assertFalse(self.containers[release.FRONTDOOR]["State"]["Running"])
        self.containers[name]["State"]["Running"] = operation == "start"
        return cid

    def compose_up(self, path, project, service):
        self.assertFalse(self.containers[release.FRONTDOOR]["State"]["Running"])
        i = int(service.removeprefix("node"))
        ref = self.compose_config(path, project)["services"][service]["image"]
        name = release.FORGE_NODES[i]
        self.events.append(("compose", name, ref))
        if self.failure == (name, ref):
            raise RuntimeError("simulated compose failure")
        self.containers[name] = self.make_node(i, ref)

    def rotate(self, apply=True):
        return release.rotate_native(self.root, self.NEW, self.COMMIT, self.TREE,
                                     self.RELAY_IMAGE, self.OLD, apply)

    def assert_original_live(self):
        self.assertEqual(self.path.read_bytes(), self.original)
        self.assertTrue(self.containers[release.FRONTDOOR]["State"]["Running"])
        for name in release.FORGE_NODES:
            self.assertEqual(self.containers[name]["Image"], self.OLD)
            self.assertTrue(self.containers[name]["State"]["Running"])

    def test_exact_image_line_replacement_and_scope(self):
        self.assertEqual(release.replace_compose_images(
            self.original, {self.OLD_REF: 4}, self.NEW_REF), self.replacement)
        with self.assertRaisesRegex(RuntimeError, "reference count"):
            release.replace_compose_images(self.original, {self.OLD_REF: 3}, self.NEW_REF)

    def test_native_dry_run_does_not_change_live_or_compose(self):
        self.rotate(False)
        self.assert_original_live()
        self.assertEqual(self.events, [])
        self.assertEqual(list(self.root.iterdir()), [self.path])

    def test_unexpected_live_native_base_is_not_overwritten(self):
        self.containers[release.FORGE_NODES[0]]["Image"] = "sha256:" + "9" * 64
        with self.assertRaisesRegex(RuntimeError, "Native base image changed"):
            self.rotate()
        self.assertEqual(self.events, [])
        self.assertEqual(self.path.read_bytes(), self.original)

    def test_stale_web_base_rejects_before_native_rotation(self):
        _, old_sha = make_release(self.root, OLD)
        _, new_sha = make_release(self.root, NEW)
        with patch.object(release, "live_version", return_value=OLD), \
                patch.object(release, "rotate_native") as rotate:
            with self.assertRaisesRegex(RuntimeError, "Web base version changed"):
                release.activate_forge(self.root, NEW, new_sha, self.NEW, self.COMMIT,
                                       self.TREE, self.RELAY_IMAGE, self.OLD,
                                       "7" * 20, old_sha, True)
            rotate.assert_not_called()

    def test_joint_activation_binds_independent_web_source_before_rotation(self):
        _, old_sha = make_release(self.root, OLD)
        target, _ = make_release(self.root, NEW)
        dist = target / "dist"
        web_source = ("e" * 40, "f" * 40)
        info = json.dumps({"sourceCommit": web_source[0], "sourceTree": web_source[1]}).encode()
        (dist / "forge-build-info.json").write_bytes(info)
        manifest = dist / "offline-assets.json"
        data = json.loads(manifest.read_bytes())
        data["files"].append({"url": "/forge-build-info.json", "bytes": len(info),
                              "sha256": hashlib.sha256(info).hexdigest()})
        data["totalBytes"] += len(info)
        manifest.write_text(json.dumps(data))
        new_sha = release.digest(manifest)
        args = (self.root, NEW, new_sha, self.NEW, self.COMMIT, self.TREE,
                self.RELAY_IMAGE, self.OLD, OLD, old_sha, True)
        with patch.object(release, "live_version", return_value=OLD), \
                patch.object(release, "verify_live"), \
                patch.object(release, "rotate_native") as rotate, \
                patch.object(release, "empty_games"), \
                patch.object(release, "empty_authority"), \
                patch.object(release, "activate") as activate:
            for wrong in (None, (web_source[0], self.TREE), (self.COMMIT, web_source[1])):
                with self.subTest(wrong=wrong):
                    with self.assertRaisesRegex(RuntimeError, "qualified Web source"):
                        release.activate_forge(*args, web_source=wrong)
                    rotate.assert_not_called()
                    activate.assert_not_called()
            release.activate_forge(*args, web_source=web_source)
            rotate.assert_called_once_with(self.root, self.NEW, self.COMMIT, self.TREE,
                                           self.RELAY_IMAGE, self.OLD, True)
            activate.assert_called_once_with(self.root, NEW, new_sha, True)
        # Even when Web was already switched, an explicit joint identity must
        # be verified before touching Native; native-only callers omit it.
        with patch.object(release, "live_version", return_value=NEW), \
                patch.object(release, "verify_live"), \
                patch.object(release, "rotate_native") as rotate:
            with self.assertRaisesRegex(RuntimeError, "qualified Web source"):
                release.activate_forge(*args, web_source=(self.COMMIT, self.TREE))
            rotate.assert_not_called()

    def test_native_busy_before_maintenance_never_mutates(self):
        with patch.object(release, "empty_games", side_effect=RuntimeError("busy")):
            with self.assertRaisesRegex(RuntimeError, "busy"):
                self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events, [])

    def test_new_seat_after_ingress_close_restores_ingress_without_touching_hosts(self):
        self.busy_after_close = True
        with self.assertRaisesRegex(RuntimeError, "Connected human"):
            self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events, [("stop", release.FRONTDOOR), ("start", release.FRONTDOOR)])

    def test_compose_candidate_drift_rejects_before_ingress_close(self):
        def changed(path, project):
            config = self.compose_config(path, project)
            if path != self.path:
                config["services"]["node0"]["user"] = "0:0"
            return config
        with patch.object(release, "compose_config", side_effect=changed):
            with self.assertRaisesRegex(RuntimeError, "more than selected images"):
                self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events, [])

    def test_successful_rotation_preserves_backups_and_restores_ingress(self):
        self.rotate()
        self.assertEqual(self.path.read_bytes(), self.replacement)
        backup = self.path.with_name(self.path.name + ".before-forge-" + self.COMMIT)
        self.assertEqual(backup.read_bytes(), self.original)
        self.assertEqual(self.events[0], ("stop", release.FRONTDOOR))
        self.assertEqual(self.events[-1], ("start", release.FRONTDOOR))
        for name in release.FORGE_NODES:
            self.assertEqual(self.containers[name]["Image"], self.NEW)
            self.assertTrue(self.containers[name]["State"]["Running"])

    def test_failure_after_partial_native_switch_restores_original_compose_and_hosts(self):
        self.failure = (release.FORGE_NODES[1], self.NEW_REF)
        with self.assertRaisesRegex(RuntimeError, "simulated compose failure"):
            self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events[-1], ("start", release.FRONTDOOR))

    def test_interruption_after_partial_native_switch_restores_original(self):
        def interrupted(path, project, service):
            if service == "node1" and self.NEW_REF in path.read_text():
                raise KeyboardInterrupt("SSH hangup")
            self.compose_up(path, project, service)
        with patch.object(release, "compose_up", side_effect=interrupted):
            with self.assertRaisesRegex(KeyboardInterrupt, "SSH hangup"):
                self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events[-1], ("start", release.FRONTDOOR))

    def pending_native(self):
        # Persist only actual preimages; construct the cut by performing the
        # exact individual Docker operations, then discard in-memory state.
        nodes, files = release.native_plan(self.root, self.NEW, self.NEW_REF)
        staged = release.prepare_compose_files(files, self.COMMIT)
        release.begin_recovery(self.root, release.native_recovery_record(
            self.root, nodes, files, release.inspect(release.FRONTDOOR),
            ("same-relay", "same-start"), self.NEW, self.COMMIT, self.TREE,
            self.RELAY_IMAGE))
        for path in staged.values():
            path.unlink()
        self.assertIsNotNone(release.read_recovery(self.root))

    def test_hard_cut_mid_native_rotation_replays_durable_preimages(self):
        self.pending_native()
        release.docker("stop", "front")
        for i in range(4):
            release.docker("stop", self.containers[release.FORGE_NODES[i]]["Id"])
        release.write_file(self.path, self.replacement, self.path.stat().st_mode & 0o777)
        release.compose_up(self.path, "forge-test", "node0")
        # A missing container is also a valid crash cut of Compose recreate.
        del self.containers[release.FORGE_NODES[1]]
        self.bind("fetch", lambda *_: (b"", {}))
        self.bind("relay_health", lambda: {"status": "ok", "rooms": 4})
        self.assertEqual(release.recover_release(self.root), "rolled-back-native")
        self.assert_original_live()
        self.assertEqual(release.recover_release(self.root), "none")

    def test_hard_cut_after_all_native_hosts_started_keeps_qualified_target(self):
        self.pending_native()
        release.docker("stop", "front")
        for name in release.FORGE_NODES:
            release.docker("stop", self.containers[name]["Id"])
        release.write_file(self.path, self.replacement, self.path.stat().st_mode & 0o777)
        for i in range(4):
            release.compose_up(self.path, "forge-test", f"node{i}")
        self.bind("fetch", lambda *_: (b"", {}))
        self.bind("relay_health", lambda: {"status": "ok", "rooms": 4})
        before = len(self.events)
        self.assertEqual(release.recover_release(self.root), "completed-native")
        self.assertEqual(self.events[before:], [("start", release.FRONTDOOR)])
        self.assertEqual(self.path.read_bytes(), self.replacement)
        self.assertEqual(release.recover_release(self.root), "none")

    def test_hard_cut_retained_game_restores_ingress_but_preserves_hosts(self):
        self.pending_native()
        release.docker("stop", "front")
        before = len(self.events)
        with patch.object(release, "empty_games", side_effect=RuntimeError("Retained game")):
            with self.assertRaisesRegex(RuntimeError, "Retained game"):
                release.recover_release(self.root)
        self.assertEqual(self.events[before:], [("start", release.FRONTDOOR)])
        self.assert_original_live()
        self.assertIsNotNone(release.read_recovery(self.root))

    def test_hard_cut_changed_compose_preimage_does_not_overwrite(self):
        self.pending_native()
        release.docker("stop", "front")
        self.path.write_bytes(b"foreign change")
        before = len(self.events)
        with self.assertRaisesRegex(RuntimeError, "preimage drift"):
            release.recover_release(self.root)
        self.assertEqual(self.events[before:], [("start", release.FRONTDOOR)])
        self.assertEqual(self.path.read_bytes(), b"foreign change")
        self.assertIsNotNone(release.read_recovery(self.root))

    def test_resource_constraint_drift_triggers_rollback(self):
        def drift(path, project, service):
            self.compose_up(path, project, service)
            name = release.FORGE_NODES[int(service.removeprefix("node"))]
            if self.containers[name]["Image"] == self.NEW:
                self.containers[name]["HostConfig"]["Memory"] = 0
        with patch.object(release, "compose_up", side_effect=drift):
            with self.assertRaisesRegex(RuntimeError, "constraints changed"):
                self.rotate()
        self.assert_original_live()

    def test_noop_does_not_require_idle_or_restart_frontdoor(self):
        for i, name in enumerate(release.FORGE_NODES):
            self.containers[name] = self.make_node(i, self.NEW_REF)
        with patch.object(release, "empty_games", side_effect=RuntimeError("busy")):
            self.rotate()
        self.assertEqual(self.events, [])

    def test_empty_game_guard_rejects_retained_game_without_connections(self):
        health = {"status": "ok", "rooms": 4, "connected_players": 4}
        metrics = [
            'manabrew_relay_connections{kind="human"} 0',
            'manabrew_relay_connections{kind="bot"} 0',
            'manabrew_relay_rooms{status="lobby",hosted="true"} 4',
            *[f'manabrew_relay_rooms{{status="{status}",hosted="{hosted}"}} 0'
              for status in ("in_game", "finished") for hosted in ("true", "false")],
        ]
        # Restore the real metric guard for these source-level negative cases.
        fn = self.real_empty_games
        with patch.object(release, "fetch", side_effect=[
                ("\n".join(metrics).encode(), {}), (json.dumps(health).encode(), {})]):
            fn(4)
        metrics[3] = 'manabrew_relay_rooms{status="in_game",hosted="true"} 1'
        with patch.object(release, "fetch", return_value=("\n".join(metrics).encode(), {})):
            with self.assertRaisesRegex(RuntimeError, "Retained game"):
                fn(4)

    def test_relay_drift_before_ingress_close_refuses_without_mutation(self):
        with patch.object(release, "verify_relay_boundary",
                          side_effect=[("same-relay", "same-start"), ("other-relay", "other-start")]):
            with self.assertRaisesRegex(RuntimeError, "Ingress or relay changed"):
                self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events, [])

    def test_candidate_wrong_tree_or_role_rejected_before_mutation(self):
        for changed in ("tree", "role"):
            with self.subTest(changed=changed):
                image = self.image_inspect(self.NEW_REF)
                if changed == "tree":
                    image["Config"]["Labels"]["net.commonthing.magic.source-tree"] = "0" * 40
                else:
                    image["Config"]["Entrypoint"] = ["manabrew-server"]
                with patch.object(release, "image_inspect", return_value=image):
                    with self.assertRaisesRegex(RuntimeError, "identity or role"):
                        self.rotate()
        self.assert_original_live()
        self.assertEqual(self.events, [])


if __name__ == "__main__":
    unittest.main()
