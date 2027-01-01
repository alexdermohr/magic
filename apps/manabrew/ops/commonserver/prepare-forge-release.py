#!/usr/bin/env python3
"""Build a source-bound Forge release candidate without changing live services."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tomllib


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
    "ops/commonserver/reconcile-deck-release.py",
    "ops/commonserver/test_deck_reconcile.py",
    "ops/commonserver/activate-web-release.py",
    "ops/commonserver/test_web_release.py",
    "ops/commonserver/manabrew-deck-reconcile.service",
    "ops/commonserver/manabrew-deck-reconcile.timer",
    "ops/commonserver/qualify-forge-release.mjs",
    "ops/commonserver/seat-client.mjs",
    "ops/commonserver/seat-openai.mjs",
    "ops/commonserver/seat-client.test.mjs",
    "ops/commonserver/seat-events.mjs",
    "ops/commonserver/seat-events.test.mjs",
    "ops/commonserver/seat-voice.mjs",
    "ops/commonserver/seat-voice-browser.mjs",
    "ops/commonserver/manabrew-seat.service",
    "ops/commonserver/manabrew-ada-seat.service",
    "ops/commonserver/README.md",
    # Installed by hand on Commonserver; no web, node or relay build reads them.
    "ops/commonserver/Caddyfile",
    "ops/commonserver/bug-report.py",
    "ops/commonserver/manabrew-bug-report@.service",
    "ops/commonserver/test_frontdoor.py",
    "ops/commonserver/pull-ranked-record.py",
    "ops/commonserver/test_pull_ranked_record.py",
    "ops/commonserver/manabrew-ranked-backup.service",
    "ops/commonserver/manabrew-ranked-backup.timer",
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


VERSION_METADATA = {
    "package.json", "Cargo.lock", "ops/manifest.json",
    "src-tauri/Cargo.toml", "src-tauri/tauri.conf.json",
    NATIVE_NODE + "Cargo.toml",
}
QUALIFICATION_ONLY_FILES = {
    "LICENSE-DECK-CODE-MIT",
    "LICENSE.md",
    "docs/DECK_PLAY_LINKS.md",
    "docs/OBSERVABILITY.md",
    "docs/deck-code-vectors.json",
    "scripts/test-ipad-auto-upgrade.mjs",
    "scripts/test-ipad-deck-storage-quota.mjs",
    "scripts/test-ipad-preserve-local-art.mjs",
    "scripts/test-ipad-recovery-upgrade.mjs",
    "scripts/test-ipad-site-login.mjs",
    "forge-harness/src/test/java/forge/harness/common/HarnessPlayPlumbingTest.java",
    "scripts/forge-tests/controlled-large-recovery.mjs",
    "tests/e2e-ui/forge-wasm-autopass.mjs",
    "src/lib/appInit.test.ts",
    "src/components/prompts/internal/informational.test.ts",
    "docs/agents/GAME_CARD_PREVIEW.md",
    "src/components/game/game.utils.test.ts",
}
PIXI_BOARD = "src/pixi/"
RENDER_FILES = {
    "src/api/scryfall.ts", "src/lib/cardLayout.ts",
    "src/lib/cardRenderFace.ts", "src/pixi/CardSprite.ts",
    "src/components/game/GameBoardAccessibility.tsx",
    "src/components/game/modals/BugReportAttachments.tsx",
    "src/components/game/modals/BugReportModal.tsx",
}


def version_impact(source, baseline, target, path):
    # Compare complete committed metadata, normalizing only release versions
    # of the two local packages. Other changes remain compatibility-sensitive.
    if source is None or baseline is None or target is None:
        return None
    rel = path[len(APP):]

    def unique_object(pairs):
        value = {}
        for key, item in pairs:
            if key in value:
                raise ValueError("Duplicate metadata key")
            value[key] = item
        return value

    def normalize_version(item, key):
        old = item[key]
        if not isinstance(old, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", old):
            raise ValueError("Invalid release version")
        item[key] = "0.0.0"
        return old

    def normalized(rev):
        data = git(source, "show", f"{rev}:{path}")
        node_version = None
        if rel.endswith(".json"):
            value = json.loads(data, object_pairs_hook=unique_object)
            if rel == "ops/manifest.json":
                if type(value["version"]) is not int:
                    raise ValueError("Invalid manifest version")
                value["version"] = 0
                packages = value["packages"]
                normalize_version(packages, "manabrew")
                if "self-hosted-node" in packages:
                    node_version = normalize_version(packages, "self-hosted-node")
            else:
                normalize_version(value, "version")
        else:
            value = tomllib.loads(data)
            if rel == "Cargo.lock":
                for name in ("manabrew", "self-hosted-node"):
                    packages = [item for item in value["package"] if item.get("name") == name]
                    if name == "self-hosted-node" and not packages:
                        continue
                    if len(packages) != 1 or any(key in packages[0] for key in ("source", "checksum")):
                        raise ValueError("Ambiguous or non-workspace release package")
                    version = normalize_version(packages[0], "version")
                    if name == "self-hosted-node":
                        node_version = version
            else:
                package = value["package"]
                name = "self-hosted-node" if rel == NATIVE_NODE + "Cargo.toml" else "manabrew"
                if package["name"] != name:
                    raise ValueError("Unexpected release package")
                version = normalize_version(package, "version")
                if name == "self-hosted-node":
                    node_version = version
        # Canonical serialization distinguishes e.g. booleans from integers.
        return json.dumps(value, sort_keys=True, allow_nan=False), node_version

    try:
        before, old_node = normalized(baseline)
        after, new_node = normalized(target)
        if before != after:
            return None
        if rel == NATIVE_NODE + "Cargo.toml":
            return {"native"}
        return {"native", "web"} if old_node != new_node else {"web"}
    except (ValueError, KeyError, TypeError, AttributeError, OSError, subprocess.CalledProcessError):
        return None


def unused_optional_loop_import_cleanup_only(source, baseline, target, path):
    # This explicit build probe already passed in the retained native image.
    # Reuse only when the committed delta is exactly the two unused imports;
    # all other edits (including missing source evidence) still require native.
    if source is None or baseline is None or target is None:
        return False
    try:
        def blob(revision):
            return subprocess.check_output(
                ["git", "-C", str(source), "show", f"{revision}:{path}"],
                stderr=subprocess.PIPE)

        before = blob(baseline)
        after = blob(target)
        cleaned = before
        for line, name in (
                (b"import forge.game.GameEndReason;\n", b"GameEndReason"),
                (b"import forge.game.ability.AbilityKey;\n", b"AbilityKey")):
            if cleaned.splitlines(keepends=True).count(line) != 1 or len(
                    re.findall(rb"\b" + name + rb"\b", before)) != 1:
                return False
            cleaned = cleaned.replace(line, b"", 1)
        return cleaned == after
    except (OSError, subprocess.CalledProcessError):
        return False


# #301/#307: reviewed byte-identical canonical witness serialization.
# The precise transition was qualified on the combined native image against
# the exact deployed relay and on WebImage with identical replay witnesses.
# Do not generalize to later changes of GameCheckpoint or other harness files.
REVIEWED_GAME_CHECKPOINT_SERIALIZATION = (
    "68cba054f5bfad5e0eb7b1c24ffa9729bdee087764ff94f4add93fa32a7cd2ee",
    "96a8fde8c6bcb1d4b501d58986680b77c7c8e8f684add2b78b815fbf6d885259",
)


# #307: only the reviewed packaged-cover warmup removal. appInit also starts
# the platform and relay availability, so never classify arbitrary edits as UI-only.
REVIEWED_COVER_PRELOAD_REMOVAL = (
    "10e19ca0f784da06ad83938e09dacafa54300d459fd4d1634b86047927398312",
    "8dfc4dea22b35a9af7a9c6639f7b53c0770bd3b4475d67a181a677d5f1598952",
)


# #313 removed one redundant abort RPC and its wrapper. These two files
# were qualified together against the deployed relay. Keep native rebuild
# and gameplay qualification mandatory, including for this exact transition.
HOSTED_BACKEND = APP + NATIVE_NODE + "src/engine_backend/"
REVIEWED_HOSTED_CLEANUP = {
    HOSTED_BACKEND + "java_backend.rs": (
        "86a09c458fc8647a393b9b77157ed8ee4253615238f4430f0200d3916fee11e0",
        "d62dae84e3e27404d6987610b9270eec178cb582d33891e0ecd6c51ebc1fc4d4",
    ),
    HOSTED_BACKEND + "java_backend/journal_engine.rs": (
        "bb75544586ac1253bb9c9973516b053f1a7a94c2f0b57050a07005ae689da877",
        "e11813dfaec08159f347a7828ce0fed65ceda2bd750d7beb95698295dfd69003",
    ),
}


# #321 / v3.102.3: exact reviewed transitions against the deployed relay.
# MaybePay is internal Forge legality/payment code, and the two
# publication/documentation edits do not
# enter the local release. Unknown/reversed transitions retain the default.
# Native and web qualification, actual relay identity and activation stay gated.
REVIEWED_UPSTREAM_V31023 = {
    'apps/manabrew/.github/workflows/publish.yml': (
        ('e1e8394ce276ec8ad2b9ecbeaa1716aa6c1c65e2b9c8bfce3915f43b6458f548',
         'bd85fe541e1799e1fb60b2bdc766c3005a8c85ce11eb884a1a96bb7af8ca8726'),
        (),
    ),
    'apps/manabrew/forge-harness/src/main/java/forge/harness/common/MaybePay.java': (
        ('031d624e42a34f6f3d48e661645382640a183aa325c7a3513edd919f3f4a598f',
         '2e19aa64226f1a0747c882ac66bbb5042208c590f62c79ce3649198f62bb3562'),
        ('native', 'web', 'webimage'),
    ),
    'apps/manabrew/website/src/content/docs/download-ios.mdx': (
        ('52b564a156a62e850fa37d657abe0e262a44a5d55556e4471d17e01e418f7abb',
         '7753a8605d2153963a1f586e65254b3b6908e174eda5434194fd59ff1b354217'),
        (),
    ),
}

# #331: the installed client exposes the existing local sync and its result.
# Neither transition changes the protocol. Unknown revisions still require review.
REVIEWED_LOBBY_DECK_SYNC = {
    APP + "src/components/layout/AppShell.tsx": (
        "022418af88978a767e9f1a43247e5ce5a6219079627f365f26c35bd9051eae32",
        "06d640abe72094efaed8835f19cc9a431a7b1baca08ff6c2f30be5704a9b33a7",
    ),
    APP + "src/stores/useDeckStore.ts": (
        "5e76651cca11b13b754e8ae933b99dd476b9f22ca57fcb942bf8523d6c793959",
        "893d7e9edc8f3e62eed019c7428f9e4eacd93342d163840661e8471b0deecb79",
    ),
}


# #326: exact shared presentation and auto-ack change. No transport,
# journal, or protocol edits. Keep later unrelated UI edits conservative.
REVIEWED_AI_NOTICE = {
    APP + "src/components/prompts/internal/informational.ts": (
        "377840c0c8577b48f2ba437e6d8c3edbe1092e44c381f9b12d148b36d1a95177",
        "5728788b3febb3b7fc0767f7ed3dfa31ce89d62882848c426727cca3b2bffa43",
    ),
    APP + "src/views/Game.tsx": (
        "153b82ab2d62adba7764741c7cab412fced4308423492121fc4a4ae25fa2caca",
        "cf8ac293d138d5b71ddf0d649fe2543245987958855e103c37c00ca919e7171c",
    ),
}


# #420/#421: exact reviewed card-face recovery and touch inspect-first
# deltas from the deployed baseline. The native Dockerfile consumes none of
# these files. Preserve the relay guard for reverse, missing or later content.
REVIEWED_CARD_PREVIEW_RECOVERY = {
    APP + "src/components/game/game.utils.ts": (
        "96c4cf7a908291774f739ebc53ee95913670805d2e8c4f33ec7527d9b56f3652",
        "1632db118246b585d3d16c4384d964d17bb16cff0ca8659b8b920a4641c26b82",
    ),
    APP + "src/hooks/useHandDrag.ts": (
        "99b15b6254e94ec6ecfe8993c61077fa6963bfe615b0a3330c7e25a12292999a",
        "2e0a7f0b645460b82a0448b3f0ccb0daf0227efb824157a428a4cfec2e8c9e27",
    ),
    APP + "src/lib/cardComposition.ts": (
        "914e1ca5d4d60bed79f0253e0cd2db43bf4c945c50ff8653525fc4edac69e193",
        "96255cd80645d3082935d045573e337052272369434439ff55b8502502bd2e67",
    ),
    APP + "src/lib/cardFaceStore.ts": (
        "e8c2354e575e7c62e808a534668063ca3f0c1217e4e38a4c93ae9358f89f0332",
        "d02943aedafc403414eeccfdc3f6085a8c5a739dacd45712a41404ab6f85555f",
    ),
    APP + "src/lib/cardRenderTypes.ts": (
        "46075448e1b27fa5c02b83c27193a4cae66583d4d6fc3fd1a2bfa3fe41831e3a",
        "3fc78726fc9073a8e44d50b708218a743c12a2dbc91ee9e15aa0edb6fdde9975",
    ),
    APP + "src/lib/cardRenderer.ts": (
        "19fcfaca5eb47af2375032acb9bf5eb2e2afa1e40eb7a2b0b64efef84907d044",
        "a2e7454501e2afd6d9d4e90908b17da5eb931b5593a6cd52c36010904062c11c",
    ),
    APP + "src/views/Game.tsx": (
        "4b7a36d625ab1db7e6fdb1df451affd007f339e4acac0e9855afe88413ccddbc",
        "6c43218d86a6e6d95256de66ed1f9d4eeb49a2de8ecb33c46acb0a6b4bda6d58",
    ),
}


def reviewed_transition(source, baseline, target, path, expected):
    if source is None or baseline is None or target is None:
        return False
    try:
        digests = tuple(hashlib.sha256(subprocess.check_output(
            ["git", "-C", str(source), "show", f"{revision}:{path}"],
            stderr=subprocess.PIPE)).hexdigest() for revision in (baseline, target))
        return digests == expected
    except (OSError, subprocess.CalledProcessError):
        return False


# #356: these repository checks are not inputs to either engine or the client.
# Keep unknown workflow/script paths conservative.
REPOSITORY_CHECKS = {
    ".github/workflows/manabrew-upstream-first.yml",
    ".github/workflows/manabrew-web-tests.yml",
    ".github/workflows/manabrew-harness-tests.yml",
    "scripts/manabrew-patch-table.py",
    "scripts/manabrew-upstream-audit.py",
    "scripts/test-manabrew-upstream-audit.py",
}


# Only the relay consumes resume_only. Native senders still omit false on
# the wire and the Forge engines do not change. Pin both ends of this delta.
REVIEWED_RESUME = {
    "apps/manabrew/manabrew-rs/crates/loadgen/src/main.rs": (
        "0cfd99a224f3962206c97220d1093a03dbad88b576ae15723d5d714eca8b2a09",
        "6bb0e09f59667664edefb4a9f18fbf128c05a674e33b393635c16b8489caf7f9"),
    "apps/manabrew/manabrew-rs/crates/manabot/src/state.rs": (
        "5088bf34550cb08962d5c95adc309684b19f29c661f556e90d7514777dcc6ff0",
        "b61f10e0ac74e0f278a226d741be3d874bcfef212010aa8f11d86800890e2165"),
    "apps/manabrew/manabrew-rs/crates/manabrew-relay-protocol/src/lib.rs": (
        "2eac7176d2a37fb46d0485e79d8612f7f9bbde1161ff88a82d659165eebb5c85",
        "602d0d00e1207d8cd388b716bef79d30e882691babb4861bcea899d60993d109"),
    "apps/manabrew/manabrew-rs/crates/manabrew-server/src/connection.rs": (
        "1be432ec9571876d832f5bf2b363376294570bdd16c1b04091753c4ce6a428d8",
        "8117af0c19e6de01f47b91429872c6bcad97f35c020aa6cdba1e8cd10c801dd2"),
    "apps/manabrew/manabrew-rs/crates/networking-tests/tests/support/mod.rs": (
        "a0d618a9bb0edf28261367da6f7afbcbe681ead001a894b17d01922acafb142e",
        "5a2efa099de4322cdce1dc48c4006c0088f3dd5c6fe6cb8d5e52b447f8c5cfea"),
    "apps/manabrew/manabrew-rs/crates/self-hosted-node/src/host.rs": (
        "49e8d9f8f8534f8a8354545c3febfec119ea6f002cd697cf14afebcdd87187fa",
        "49feb7863ac6af8eda7ad84766a796483d07c52e13a9493bab3bf304a571325d"),
    "apps/manabrew/manabrew-rs/crates/self-hosted-node/tests/hosted_smoke.rs": (
        "6427b7571b7e79c503405f170f8765e12a7ad02211fc792f173a6ffc9145b5dd",
        "6d99e1c27273515b1564980c6bfa9b0e569eb690aaceccdfb485a92b8e627f2d"),
}


def impact(path, source=None, baseline=None, target=None):
    if path in REPOSITORY_CHECKS:
        return set()
    if path.startswith("decks/"):
        return {"decks"}
    if path.startswith("docs/") or path in ("README.md", "CONTRIBUTING.md"):
        return set()
    if path.startswith(APP):
        rel = path[len(APP):]
        if rel in TOOL_FILES or rel == "CHANGELOG.md" or rel.startswith("scripts/engine-bench/"):
            return set()
        # Only reviewed regression entrypoints that are not packaged runtime
        # inputs or explicit engine-build probes. Qualify changes separately
        # against the existing runtime (Java 17 / actual browser as applicable).
        # Unknown tests and build probes retain their existing impact.
        if rel in QUALIFICATION_ONLY_FILES:
            return set()
        if path in REVIEWED_RESUME and reviewed_transition(
                source, baseline, target, path, REVIEWED_RESUME[path]):
            return {"relay-review"}
        # Relay room implementation and its ownership regression tests are
        # not inputs to either Forge engine build. Still require the separate
        # relay compatibility gate before automatic release activation.
        if rel in ("manabrew-rs/crates/manabrew-server/src/room.rs",
                   "manabrew-rs/crates/manabrew-server/tests/session_ownership.rs"):
            return {"relay-review"}
        # Reviewed rendering/accessibility modules do not feed the relay.
        if rel in RENDER_FILES:
            return {"web"}
        # The Pixi board only draws state and forwards prompt answers through
        # the generated protocol types; it opens no connection and defines no
        # wire message. Protocol, platform and store changes keep the gate.
        if rel.startswith(PIXI_BOARD):
            return {"web"}
        if rel == "src/lib/appInit.ts" and reviewed_transition(
                source, baseline, target, path, REVIEWED_COVER_PRELOAD_REMOVAL):
            return {"web"}
        upstream = REVIEWED_UPSTREAM_V31023.get(path)
        if upstream is not None and reviewed_transition(
                source, baseline, target, path, upstream[0]):
            return set(upstream[1])
        lobby = REVIEWED_LOBBY_DECK_SYNC.get(path)
        if lobby is not None and reviewed_transition(source, baseline, target, path, lobby):
            return {"web"}
        notice = REVIEWED_AI_NOTICE.get(path)
        if notice is not None and reviewed_transition(source, baseline, target, path, notice):
            return {"web"}
        recovery = REVIEWED_CARD_PREVIEW_RECOVERY.get(path)
        if recovery is not None and reviewed_transition(source, baseline, target, path, recovery):
            return {"web"}
        if rel in VERSION_METADATA:
            versions = version_impact(source, baseline, target, path)
            if versions is not None:
                return versions
        # The native Dockerfile copies public/preset_decks; generated protocol
        # input is used to compile Java prompts. Neither is UI-only.
        if (rel.startswith("src/") and not rel.startswith("src/protocol/")) or (
                rel.startswith("public/") and not rel.startswith(SHARED_PUBLIC)):
            return {"web", "relay-review"}
        # The reviewed SimpleAi policy is compiled into both the Rust hosted
        # node and browser bot WASM, not the Java harness or relay protocol.
        # Keep other bot/dependency inputs conservative; the exact-relay
        # gameplay qualification still gates activation of the new node.
        if rel == "manabrew-rs/crates/manabot/src/agent/simple_ai.rs":
            return {"native", "web"}
        if path in REVIEWED_HOSTED_CLEANUP and all(
                reviewed_transition(source, baseline, target, name, pair)
                for name, pair in REVIEWED_HOSTED_CLEANUP.items()):
            return {"native"}
        if rel.startswith(NATIVE_NODE + "src/"):
            return {"native", "relay-review"}
        # These are actual engine-build inputs, not relay/protocol inputs.
        # Routine activation still requires a real game with the exact relay.
        if rel == NATIVE_NODE + "Dockerfile":
            return {"native"}
        if rel == "scripts/build-forge-wasm.sh":
            return {"web", "webimage"}
        # Only writes dist/personal-decks.json; neither engine build reads it.
        if rel == "scripts/generate-ipad-personal-decks.py":
            return {"web", "decks"}
        # This shared probe is explicitly run in BOTH build paths. A probe-only
        # change must rerun the web overlay tests, but does not change the
        # native runtime jar or OCI contents. Preserve its tested native image.
        if rel == "forge-harness/src/test/java/forge/harness/common/CardPropertyFastpathProbe.java":
            return {"web", "webimage"}
        if (rel == "forge-harness/src/test/java/forge/harness/common/OptionalControllerLoopProbe.java"
                and unused_optional_loop_import_cleanup_only(source, baseline, target, path)):
            return {"web", "webimage"}
        if (rel == "forge-harness/src/main/java/forge/harness/host/GameCheckpoint.java"
                and reviewed_transition(source, baseline, target, path,
                                        REVIEWED_GAME_CHECKPOINT_SERIALIZATION)):
            # This exact source transition still rebuilds both engines and
            # requires the normal native/relay and web release qualifications.
            return {"native", "web", "webimage"}
        if (rel.startswith("forge-harness/src/test/") or
                rel == "forge-harness/src/main/java/forge/harness/common/ActionSpace.java"):
            # ActionSpace is internal engine legality/choice enumeration, not
            # the relay or the wire protocol. Exact-relay gameplay qualification
            # still gates its native release. Other harness files stay unknown.
            return {"native", "web", "webimage"}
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
    web_impact = set().union(*(impact(path, source, baseline, target) for path in web_changes))
    native_impact = set().union(*(impact(path, source, native_baseline, target) for path in native_changes))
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
            "relayCompatibilityReview": "relay-review" in (web_impact | native_impact)}


HOSTED_NODES = tuple("manabrew-commonserver-forge-" + suffix for suffix in
                     ("reserve", "duel", "stack-overflow", "war-of-the-spark"))
WEB_URL = "http://127.0.0.1:18087"


def live_snapshot(remote):
    def fetch(name):
        return remote("curl", "--fail", "--silent", "--show-error", "--max-time",
                      "30", WEB_URL + "/" + name, timeout=45)

    manifest_bytes = fetch("offline-assets.json")
    manifest = json.loads(manifest_bytes)
    version = manifest["version"]
    if not re.fullmatch(r"[a-f0-9]{20}", version):
        raise ValueError("Invalid live web version")
    info_entries = [entry for entry in manifest["files"]
                    if entry["url"] == "/forge-build-info.json"]
    if len(info_entries) > 1:
        raise ValueError("Ambiguous live Forge build identity")
    info = None
    info_sha = None
    if info_entries:
        data = fetch("forge-build-info.json")
        info_sha = hashlib.sha256(data).hexdigest()
        if info_sha != info_entries[0]["sha256"] or len(data) != info_entries[0]["bytes"]:
            raise ValueError("Live Forge build identity differs from manifest")
        info = json.loads(data)
        wasm_entries = [entry for entry in manifest["files"]
                        if entry["sha256"] == info["forgeWebImageSha256"]
                        and entry["url"].endswith(".wasm")]
        if not wasm_entries:
            raise ValueError("Live Forge WebImage is absent from manifest")
    def inspect_nodes():
        return remote("sudo", "-n", "docker", "inspect", "--format",
                      "{{.Name}} {{.Id}} {{.Image}} {{.State.Running}}",
                      *HOSTED_NODES, timeout=60)

    raw = inspect_nodes()
    nodes = {}
    labels = {}
    for line in raw.decode().splitlines():
        name, cid, iid, running = line.split()
        name = name.removeprefix("/")
        if (name not in HOSTED_NODES or name in nodes or running != "true"
                or not re.fullmatch(r"[a-f0-9]{64}", cid)):
            raise ValueError("Unexpected or non-running hosted Forge node")
        iid = image_id(iid)
        if iid not in labels:
            value = remote("sudo", "-n", "docker", "image", "inspect", "--format",
                           '{{.Id}} {{index .Config.Labels "org.opencontainers.image.revision"}}',
                           iid, timeout=45).decode().strip().split(maxsplit=1)
            if not value or image_id(value[0]) != iid:
                raise ValueError("Native image identity drift")
            label = value[1] if len(value) == 2 else ""
            labels[iid] = label if HEX.fullmatch(label) else None
        nodes[name] = {"containerId": cid, "imageId": iid, "sourceCommit": labels[iid]}
    if set(nodes) != set(HOSTED_NODES):
        raise ValueError("Incomplete hosted Forge node inventory")
    # Refuse a mixed observation if a web release changed during inspection.
    if fetch("offline-assets.json") != manifest_bytes or inspect_nodes() != raw:
        raise ValueError("Live deployment changed during source inspection")
    return {"webVersion": version,
            "webManifestSha256": hashlib.sha256(manifest_bytes).hexdigest(),
            "webBuildInfoSha256": info_sha, "webBuildInfo": info, "nativeNodes": nodes}


def plan_live(source, revision, snapshot):
    target, tree = identity(source, revision)
    info = snapshot["webBuildInfo"]
    components = set()
    changed = set()
    relay_review = False
    if info is None:
        # Legacy deployments lack a manifest-bound source identity.
        components.add("web")
        engine_changed = True
        deck_changes = False
        relay_review = True
    else:
        web = info["sourceCommit"]
        engine = info["forgeWebImageSourceCommit"]
        if (identity(source, web) != (web, info["sourceTree"]) or
                identity(source, engine) != (engine, info["forgeWebImageSourceTree"])):
            raise ValueError("Live web source identity does not match Git")
        paths = changes_since(source, web, target)
        effects = set().union(*(impact(path, source, web, target) for path in paths))
        changed.update(paths)
        engine_paths = changes_since(source, engine, target)
        engine_changed = any("webimage" in impact(path, source, engine, target) for path in engine_paths)
        deck_changes = "decks" in effects
        if "web" in effects or engine_changed:
            components.add("web")
            relay_review |= "relay-review" in effects or any(
                "relay-review" in impact(path, source, engine, target) for path in engine_paths)
    needs_native = []
    compared = {}
    for name, node in snapshot["nativeNodes"].items():
        baseline = node["sourceCommit"]
        if baseline is None:
            components.add("native")
            needs_native.append(name)
            relay_review = True
            continue
        if baseline not in compared:
            paths = changes_since(source, baseline, target)
            compared[baseline] = set().union(*(impact(path, source, baseline, target) for path in paths))
            changed.update(paths)
        effects = compared[baseline]
        if "native" in effects:
            components.add("native")
            needs_native.append(name)
            relay_review |= "relay-review" in effects
    selection = ("both" if len(components) == 2 else
                 next(iter(components)) if components else "none")
    return {"sourceCommit": target, "sourceTree": tree, "changedPaths": sorted(changed),
            "components": selection, "deckChanges": deck_changes,
            "deckOnly": deck_changes and not components,
            "webImageSourceChanged": engine_changed,
            "relayCompatibilityReview": relay_review,
            "nativeNodesNeedingUpdate": sorted(needs_native), "live": snapshot}


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def image_id(value):
    match = IMAGE.fullmatch(value.strip())
    if not match:
        raise ValueError("Invalid native image identity")
    return "sha256:" + match.group(1)


NATIVE_REVISION_LABEL = "org.opencontainers.image.revision"
NATIVE_TREE_LABEL = "net.commonthing.magic.source-tree"


def native_image_source(container, iid, *, cwd=None, env=None):
    iid = image_id(iid)
    images = json.loads(run([container, "image", "inspect", iid],
                           cwd=cwd, env=env, capture=True))
    if len(images) != 1 or image_id(images[0]["Id"]) != iid:
        raise ValueError("Native image identity differs from candidate")
    config = images[0]["Config"]
    entrypoint = config.get("Entrypoint") or []
    if (not entrypoint or Path(entrypoint[0]).name != "self-hosted-node"
            or "SELF_HOSTED_NODE_ENGINE_BACKEND=forge" not in (config.get("Env") or [])):
        raise ValueError("OCI image is not a native Hosted Forge node")
    labels = config.get("Labels") or {}
    return labels.get(NATIVE_REVISION_LABEL), labels.get(NATIVE_TREE_LABEL)


def verify_native_image(container, iid, commit, tree, *, cwd=None, env=None):
    if native_image_source(container, iid, cwd=cwd, env=env) != (commit, tree):
        raise ValueError("Native image does not identify the exact committed source tree")
    return image_id(iid)


def reusable_native_image(source, target, container, iid, *, cwd=None, env=None):
    # The OCI image carries its actual build identity, never the desired revision.
    commit, tree = native_image_source(container, iid, cwd=cwd, env=env)
    if not isinstance(commit, str) or not HEX.fullmatch(commit) or identity(source, commit) != (commit, tree):
        raise ValueError("Unverified native image source identity")
    if any("native" in impact(path, source, commit, target)
           for path in changes_since(source, commit, target)):
        raise ValueError("Native build inputs changed")
    return commit, tree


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
    if any("webimage" in impact(path, source, commit, target) for path in changes_since(source, commit, target)):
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


def mark_candidate_dependencies(checkout, app):
    cache = app / "node_modules"
    inputs = [app / "package.json", app / "yarn.lock"]
    try:
        # Only the fresh release producer owns this directory. Keep source,
        # manifests, qualified payloads, and pre-existing markers untouched.
        if (cache.resolve(strict=True) != cache or not cache.is_dir()
                or cache.is_mount() or cache.stat().st_dev != app.stat().st_dev
                or any(not f.is_file() or f.is_symlink() for f in inputs)):
            return
        paths = [str(f.relative_to(checkout)) for f in inputs]
        tracked = git(checkout, "ls-files", "--", *paths,
                      str(cache.relative_to(checkout))).splitlines()
        if set(tracked) != set(paths) or git(
                checkout, "diff", "--name-only", "HEAD", "--", *paths):
            return
        with (cache / "CACHEDIR.TAG").open("xb") as marker:
            marker.write(b"Signature: 8a477f597d28d172789f06886806bc55\n")
    except FileExistsError:
        pass
    except (OSError, subprocess.CalledProcessError):
        print("Candidate dependency cache left in backup scope", file=sys.stderr)


def prepare(source, output, revision, components, container, reuse_webimage=None,
            reuse_info_sha=None, reuse_native=None):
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
    if components != "native" or not reuse_native:
        run([str(app / "scripts/bootstrap-forge.sh")], cwd=app, env=env)

    # Build native before browser-generated files enter the Docker context.
    if components in ("both", "native"):
        iidfile = output / "native-image.id"
        native_commit, native_tree = commit, tree
        if reuse_native:
            iid = image_id(reuse_native)
            native_commit, native_tree = reusable_native_image(
                source, commit, container, iid, cwd=app, env=env)
            iidfile.write_text(iid + chr(10))
        else:
            run([container, "build", "--iidfile", str(iidfile),
                 "--label", NATIVE_REVISION_LABEL + "=" + commit,
                 "--label", NATIVE_TREE_LABEL + "=" + tree,
                 "--tag", "localhost/manabrew-forge-candidate:" + commit,
                 "--file", str(app / "manabrew-rs/crates/self-hosted-node/Dockerfile"),
                 str(app)], cwd=app, env=env)
            iid = verify_native_image(container, iidfile.read_text(), commit, tree,
                                      cwd=app, env=env)
        result.update(nativeImageId=iid, nativeImageReused=bool(reuse_native),
                      nativeSourceCommit=native_commit, nativeSourceTree=native_tree)

    fresh_dependencies = False
    if components in ("both", "web"):
        prior = (reusable_webimage(source, reuse_webimage, commit, reuse_info_sha)
                 if reuse_webimage else None)
        engine_commit, engine_tree = commit, tree
        if prior:
            raw, engine_commit, engine_tree, expected_wasm, expected_js = prior
            env["MANABREW_FORGE_WEBIMAGE_DIR"] = str(raw)
        fresh_dependencies = not os.path.lexists(app / "node_modules")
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
    if fresh_dependencies:
        mark_candidate_dependencies(checkout, app)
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
    parser.add_argument("--live", action="store_true",
                        help="Resolve current source identities through the existing Commonserver read path")
    parser.add_argument("--compare", help="Exact deployed web/common source commit")
    parser.add_argument("--native-from", help="Exact native source if different from web")
    parser.add_argument("--reuse-webimage-from", type=Path,
                        help="Previously built, manifest-bound candidate directory")
    parser.add_argument("--reuse-info-sha256",
                        help="Verified forge-build-info.json hash from the previous release")
    parser.add_argument("--reuse-native-image",
                        help="Previously qualified immutable OCI image ID for the exact target tree")
    parser.add_argument("--container", choices=("podman", "docker"), default="podman")
    parser.add_argument("--build", action="store_true", help="Build, but do not deploy")
    args = parser.parse_args()
    source = args.source.resolve(strict=True)
    if args.live:
        if args.compare or args.native_from or args.components not in (None, "auto"):
            parser.error("--live resolves baselines and components itself")
        if not HEX.fullmatch(args.revision):
            parser.error("--live requires an exact target revision")
        remote = runpy.run_path(str(Path(__file__).with_name("reconcile-deck-release.py")))["remote"]
        plan = plan_live(source, args.revision, live_snapshot(remote))
        if args.reuse_webimage_from and not args.reuse_info_sha256:
            args.reuse_info_sha256 = plan["live"]["webBuildInfoSha256"]
            if args.reuse_info_sha256 is None:
                # The initial legacy deployment has no verified cache identity.
                args.reuse_webimage_from = None
        if not args.build or plan["components"] == "none":
            print(json.dumps({"status": "no-engine-build" if args.build else "planned",
                              **plan}, sort_keys=True))
            return
        components = plan["components"]
        revision = plan["sourceCommit"]
    elif args.compare:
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
        if args.native_from:
            parser.error("--native-from requires --compare")
        if args.components == "auto":
            parser.error("automatic selection requires --compare or --live")
        plan = None
        components = args.components or "both"
        revision = args.revision
    if bool(args.reuse_webimage_from) != bool(args.reuse_info_sha256):
        parser.error("WebImage reuse requires both a candidate and verified metadata hash")
    if args.build:
        if args.output is None:
            parser.error("--build requires a new --output directory")
        result = prepare(source, args.output, revision, components, args.container,
                         args.reuse_webimage_from, args.reuse_info_sha256,
                         args.reuse_native_image)
        if plan is not None:
            result["plan"] = plan
    else:
        commit, tree = identity(source, revision)
        result = {"status": "check-only", "sourceCommit": commit, "sourceTree": tree,
                  "components": components}
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
