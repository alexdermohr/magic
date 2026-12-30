#!/usr/bin/env bash
# Build the wasm Forge engine and stage it at packages/forge-wasm/, next to the
# worker; the client and the npm package import all three through the bundler,
# which hashes their names. Used locally (yarn build:forge-wasm)
# and by the web legs of staging-deploy.yml and docker-images.yml. The harness jar is built with the
# same GraalVM that native-image runs from, so no second JDK version has to be
# reconciled with the one Web Image supports.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

: "${WEBIMAGE_GRAALVM_HOME:?point at an Oracle GraalVM with Web Image (--tool:svm-wasm)}"
export JAVA_HOME="$WEBIMAGE_GRAALVM_HOME"
export PATH="$JAVA_HOME/bin:$PATH"

cd "$REPO_ROOT"

# Keep the pinned Forge checkout clean. Compile the WebImage overlays into a
# disposable copy of the harness jar.
patch_kinds=(forced-attacks commander-lethal upkeep-win commander-block card-property-fastpath inert-immediate-guard x-eligibility target-exception-order pumpall-targetability mana-probe-scope second-real-etb token-remaining-budget)
if [[ -n "${MANABREW_FORGE_AI_PATCH:-}" ]]; then
  case "$MANABREW_FORGE_AI_PATCH" in
    commander-block) ;;
    commander-pressure|commander-pressure,commander-block)
      echo "Historical commander-pressure overlay is diagnostic-only; use yarn test:forge-commander-pressure." >&2; exit 1 ;;
    *) echo "Unknown MANABREW_FORGE_AI_PATCH: $MANABREW_FORGE_AI_PATCH" >&2; exit 1 ;;
  esac
fi

forge="$REPO_ROOT/forge"
pin="$(scripts/bootstrap-forge.sh --print-pin)"
[[ "$(git -C "$forge" rev-parse HEAD)" == "$pin" ]] || {
  echo "Unexpected Forge checkout revision; expected $pin" >&2; exit 1;
}
[[ -z "$(git -C "$forge" status --porcelain)" ]] || {
  echo "Forge reference checkout must be clean" >&2; exit 1;
}

node scripts/harness.mjs build

scratch="$(mktemp -d "${TMPDIR:-/tmp}/manabrew-forge-webimage-XXXXXX")"
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch/classes"
git -C "$scratch" init -q
original_jar="$REPO_ROOT/forge-harness/target/forge-harness-jar-with-dependencies.jar"
[[ -f "$original_jar" ]] || { echo "Missing clean Forge harness jar" >&2; exit 1; }

patch_kinds+=(multiplayer-sacrifice-target devotion-layer counter-rival token-flood control-gain-loop charm-description-activator)
patched_sources=()
for kind in "${patch_kinds[@]}"; do
  case "$kind" in
    devotion-layer)
      source_paths=(forge-game/src/main/java/forge/game/GameAction.java forge-game/src/main/java/forge/game/player/Player.java forge-game/src/main/java/forge/game/staticability/StaticAbilityDevotion.java)
      patch="$REPO_ROOT/patches/forge-devotion-layer.patch"
      ;;
    counter-rival)
      source_paths=(forge-ai/src/main/java/forge/ai/PlayRelevance.java forge-ai/src/main/java/forge/ai/ability/CounterAi.java)
      patch="$REPO_ROOT/patches/forge-ai-counter-rival.patch"
      ;;
    token-flood)
      source_paths=(forge-ai/src/main/java/forge/ai/ability/TokenAi.java)
      patch="$REPO_ROOT/patches/forge-ai-token-flood.patch"
      ;;
    control-gain-loop)
      source_paths=(forge-ai/src/main/java/forge/ai/ability/ControlGainAi.java)
      patch="$REPO_ROOT/patches/forge-ai-control-gain-loop.patch"
      ;;
    charm-description-activator)
      source_paths=(forge-game/src/main/java/forge/game/ability/effects/CharmEffect.java)
      patch="$REPO_ROOT/patches/forge-charm-description-activator.patch"
      ;;
    multiplayer-sacrifice-target)
      source_paths=(forge-ai/src/main/java/forge/ai/ability/SacrificeAi.java)
      patch="$REPO_ROOT/patches/forge-multiplayer-sacrifice-target.patch"
      ;;
    forced-attacks)
      source_paths=(forge-ai/src/main/java/forge/ai/AiAttackController.java)
      patch="$REPO_ROOT/patches/forge-ai-forced-attacks.patch"
      ;;
    upkeep-win)
      source_paths=(forge-ai/src/main/java/forge/ai/AiAttackController.java forge-ai/src/main/java/forge/ai/ComputerUtilCard.java)
      patch="$REPO_ROOT/patches/forge-upkeep-win.patch"
      ;;
    commander-lethal)
      source_paths=(forge-ai/src/main/java/forge/ai/AiAttackController.java)
      patch="$REPO_ROOT/patches/forge-ai-commander-lethal.patch"
      ;;
    commander-block)
      source_paths=(forge-ai/src/main/java/forge/ai/ComputerUtilCombat.java)
      patch="$REPO_ROOT/patches/forge-ai-commander-block-threat.patch"
      ;;
    card-property-fastpath)
      source_paths=(forge-game/src/main/java/forge/game/card/CardProperty.java forge-game/src/main/java/forge/game/staticability/StaticAbilityContinuous.java)
      patch="$REPO_ROOT/patches/forge-card-property-fastpath.patch"
      ;;
    inert-immediate-guard)
      source_paths=(forge-game/src/main/java/forge/game/trigger/TriggerHandler.java forge-game/src/main/java/forge/game/ability/effects/TokenEffectBase.java forge-game/src/main/java/forge/game/GameAction.java forge-game/src/main/java/forge/game/replacement/ReplacementHandler.java forge-game/src/main/java/forge/game/Game.java)
      patch="$REPO_ROOT/patches/forge-inert-immediate-guard.patch"
      ;;
    x-eligibility)
      source_paths=(forge-ai/src/main/java/forge/ai/simulation/ComboAssembly.java)
      patch="$REPO_ROOT/patches/forge-x-eligibility.patch"
      ;;
    target-exception-order)
      source_paths=(forge-game/src/main/java/forge/game/staticability/StaticAbilityCantTarget.java)
      patch="$REPO_ROOT/patches/forge-target-exception-order.patch"
      ;;
    pumpall-targetability)
      source_paths=(forge-ai/src/main/java/forge/ai/ComputerUtilCard.java)
      patch="$REPO_ROOT/patches/forge-pumpall-targetability.patch"
      ;;
    mana-probe-scope)
      source_paths=(forge-ai/src/main/java/forge/ai/ComputerUtilMana.java forge-game/src/main/java/forge/game/Game.java forge-game/src/main/java/forge/game/GameAction.java forge-game/src/main/java/forge/game/replacement/ReplacementHandler.java forge-game/src/main/java/forge/trackable/Tracker.java)
      patch="$REPO_ROOT/patches/forge-mana-probe-scope.patch"
      ;;
    second-real-etb)
      source_paths=(forge-game/src/main/java/forge/game/GameAction.java)
      patch="$REPO_ROOT/patches/forge-second-real-etb.patch"
      ;;
    token-remaining-budget)
      source_paths=(forge-game/src/main/java/forge/game/Game.java)
      patch="$REPO_ROOT/patches/forge-token-remaining-budget.patch"
      ;;
  esac
  for source_path in "${source_paths[@]}"; do
    if [[ ! -f "$scratch/$source_path" ]]; then
      mkdir -p "$scratch/$(dirname "$source_path")"
      cp "$forge/$source_path" "$scratch/$source_path"
      patched_sources+=("$scratch/$source_path")
    fi
  done
  git -C "$scratch" apply --check "$patch"
  git -C "$scratch" apply "$patch"
done
"$JAVA_HOME/bin/javac" -cp "$original_jar" -d "$scratch/classes" "${patched_sources[@]}"
cp "$original_jar" "$scratch/forge-harness-patched.jar"
"$JAVA_HOME/bin/jar" uf "$scratch/forge-harness-patched.jar" -C "$scratch/classes" forge
export HARNESS_JAR="$scratch/forge-harness-patched.jar"
mkdir -p "$scratch/probe"
"$JAVA_HOME/bin/javac" -cp "$HARNESS_JAR" -d "$scratch/probe" \
  forge-harness/src/test/java/forge/harness/common/ReplayAiBudgetProbe.java \
  forge-harness/src/test/java/forge/harness/common/ForcedAttackProbe.java \
  forge-harness/src/test/java/forge/harness/common/OloroProbe.java \
  forge-harness/src/test/java/forge/harness/common/CommanderBlockThreatProbe.java \
  forge-harness/src/test/java/forge/harness/common/CommanderLethalAttackProbe.java \
  forge-harness/src/test/java/forge/harness/common/CardPropertyFastpathProbe.java \
  forge-harness/src/test/java/forge/harness/common/InertImmediateGuardProbe.java \
  forge-harness/src/test/java/forge/harness/common/OptionalControllerLoopProbe.java \
  forge-harness/src/test/java/forge/harness/common/EtbReplacementProbe.java \
  forge-harness/src/test/java/forge/harness/common/DevotionPassProbe.java \
  forge-harness/src/test/java/forge/harness/common/MarvoClashTest.java \
  forge-harness/src/test/java/forge/harness/common/DynamicSacrificeProbe.java \
  forge-harness/src/test/java/forge/harness/common/CounterRivalProbe.java \
  forge-harness/src/test/java/forge/harness/common/TokenFloodProbe.java \
  forge-harness/src/test/java/forge/harness/common/ControlGainLoopProbe.java \
  forge-harness/src/test/java/forge/harness/common/CharmDescriptionProbe.java \
  forge-harness/src/test/java/forge/harness/common/XEligibilityProbe.java \
  forge-harness/src/test/java/forge/harness/common/FixedManaXProbe.java \
  forge-harness/src/test/java/forge/harness/common/TargetExceptionOrderProbe.java \
  forge-harness/src/test/java/forge/harness/common/PumpAllTargetabilityProbe.java \
  forge-harness/src/test/java/forge/harness/common/ManaProbeScopeProbe.java
"$JAVA_HOME/bin/java" -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.ReplayAiBudgetProbe
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.ForcedAttackProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.OloroProbe "$forge/forge-gui")
block_result="$(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CommanderBlockThreatProbe "$forge/forge-gui")"
printf '%s\n' "$block_result"
grep -Fxq 'COMMANDER_BLOCK_THREAT unblocked=1 assigned=0 blocked=0 danger=0 serious=0 trample=1 shielded=0 tallShield=0 deathtouchTrample=1 mandatoryAsUnblocked=1 optionalAsUnblocked=1' <<< "$block_result"
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CommanderLethalAttackProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CardPropertyFastpathProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CardPropertyFastpathProbe "$forge/forge-gui" batch)
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CardPropertyFastpathProbe "$forge/forge-gui" remaining-budget)
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.InertImmediateGuardProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.OptionalControllerLoopProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.EtbReplacementProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.DevotionPassProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.MarvoClashTest "$forge/forge-gui" native-archon)
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.DynamicSacrificeProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CounterRivalProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.TokenFloodProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.ControlGainLoopProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.CharmDescriptionProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.XEligibilityProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.FixedManaXProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.TargetExceptionOrderProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.PumpAllTargetabilityProbe "$forge/forge-gui")
(cd "$scratch"; "$JAVA_HOME/bin/java" -Duser.home="$scratch" -Dforge.synchronous=true \
  -cp "$scratch/probe:$HARNESS_JAR" forge.harness.common.ManaProbeScopeProbe "$forge/forge-gui")
echo "Forge patches isolated for WebImage: ${patch_kinds[*]} ($pin)"

RES=forge/forge-gui/res
BUNDLE="$REPO_ROOT/target/forge-assets-framed.txt"
cargo run --release -p forge-cardset-archive --features build --bin build-cardset-archive -- \
  "$RES/cardsfolder" "$RES/tokenscripts" "$RES/editions" "$RES/blockdata" \
  "$RES/lists/TypeLists.txt" "$REPO_ROOT/target/forge-cardset.rkyv"
cargo run --release -p forge-cardset-archive --bin emit-forge-assets -- \
  "$REPO_ROOT/target/forge-cardset.rkyv" "$BUNDLE"
FORGE_ASSETS="$BUNDLE" forge-harness/build-wasm.sh "$@"

cp forge-harness/native/wasm/forgeharness.js \
  forge-harness/native/wasm/forgeharness.js.wasm packages/forge-wasm/
echo "staged packages/forge-wasm/forgeharness.js{,.wasm}"
