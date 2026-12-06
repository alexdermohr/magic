import copy
import hashlib
import importlib.util
import json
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


if __name__ == "__main__":
    unittest.main()
