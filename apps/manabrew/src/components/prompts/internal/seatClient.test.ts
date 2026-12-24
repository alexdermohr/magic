/// <reference types="node" />
import { execFileSync } from "node:child_process";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Prompt, PromptOutput, StepKind } from "@/protocol";
import type { GameViewDto } from "@/protocol/game";
import type { PromptOverlaySpec } from "@/pixi/prompts/prompt.types";

vi.mock("@/lib/soundRuntime", () => ({ playSound: vi.fn() }));

import { isAutopassWindow } from "@/pixi/prompts/PromptLayerBase";
import { DEFAULT_OPPONENT_STOPS, getEndTurnStop, getPassStop } from "@/stores/usePhaseStopStore";
import { usePhaseStopStore } from "@/stores/usePhaseStopStore";
import { passOutput } from "./playerActions";
import { resolvePrompt } from "./promptHandlers";

// The command-line seat client has no build step, so it carries its own copy of these rules.
type Output = PromptOutput["output"];
interface SeatClient {
  trivialAnswer(prompt: Prompt): { reason: string; output: Output } | null;
  passTo(target: string, view: GameViewDto, slot: string): object;
}
const SEAT_CLIENT = "../../../../ops/commonserver/seat-client.mjs";

let seat: SeatClient;
let corpus: Prompt[] = [];

beforeAll(async () => {
  seat = (await import(/* @vite-ignore */ SEAT_CLIENT)) as SeatClient;
  corpus = execFileSync(
    "cargo",
    ["run", "-q", "-p", "manabrew-agent-interface", "--bin", "emit_prompt_fixtures"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  )
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as Prompt);
}, 180_000);

function webAnswer(prompt: Prompt): Output | null {
  if (prompt.input.type === "chooseAction") {
    const spec = {
      currentPrompt: prompt,
      localPlayerId: "player-0",
      gameView: { players: [], stack: [] },
      action: { promptActionOverride: null },
    } as unknown as PromptOverlaySpec;
    return isAutopassWindow(spec) ? passOutput(prompt, null) : null;
  }
  const show = { revealCards: false, diceRolled: false };
  const result = resolvePrompt(prompt, { prefs: { show } });
  return result.kind === "auto" ? result.respond : null;
}

function variants(prompt: Prompt): Prompt[] {
  const inputs: object[] = [{}];
  const input = prompt.input;
  switch (input.type) {
    case "chooseAction": {
      const [action] = input.actions;
      const mana = { ...action, type: "activateAbility", isManaAbility: true };
      const ability = { ...mana, isManaAbility: false };
      inputs.push({ actions: [] }, { actions: [mana] }, { actions: [mana, ability] });
      break;
    }
    case "chooseBoardTargets": {
      const candidates = input.candidates.slice(0, 1);
      for (const cancellable of [false, true])
        for (const [minTargets, maxTargets, chosenTargets] of [
          [1, 1, 0],
          [0, 1, 0],
          [1, 2, 1],
        ])
          inputs.push({ candidates, cancellable, minTargets, maxTargets, chosenTargets });
      break;
    }
    case "chooseFromSelection": {
      const options = [0, 1].map(() => ({ ...input.options[0], weight: 1, canRepeat: false }));
      inputs.push(
        { options, minTotal: 2, maxTotal: 2 },
        { options, minTotal: 1, maxTotal: 2 },
        { options: options.map((o) => ({ ...o, canRepeat: true })), minTotal: 2, maxTotal: 2 },
        { options: options.map((o) => ({ ...o, weight: 2 })), minTotal: 2, maxTotal: 2 },
        { options: [], minTotal: 0, maxTotal: 0 },
      );
      break;
    }
    case "chooseColor":
      inputs.push({ validColors: ["R"], amount: 1 }, { validColors: ["R"], amount: 2 });
      inputs.push({ validColors: ["R", "G"], amount: 1 });
      break;
    case "chooseNumber":
      inputs.push({ min: 3, max: 3 }, { min: 0, max: 3 });
      break;
    case "chooseCards": {
      const cards = input.cards.slice(0, 1);
      inputs.push({ cards, min: 1, max: 1 }, { cards, min: 2, max: 2 }, { cards, min: 0, max: 1 });
      inputs.push({ cards, min: 0, max: 0 }, { cards: [], min: 0, max: 0 });
      break;
    }
    case "chooseDamageAssignmentOrder":
      inputs.push({ blockerIds: ["a"] }, { blockerIds: ["a", "b"] }, { blockerIds: [] });
      break;
    case "chooseCombatDamageAssignment":
      inputs.push({ blockerIds: ["a"], defenderId: undefined }, { blockerIds: ["a", "b"] });
      inputs.push(
        { blockerIds: [], defenderId: "player-1" },
        { blockerIds: ["a"], defenderId: "x" },
      );
      break;
    case "scry":
      inputs.push({ cards: [] });
      break;
    case "reorder":
      inputs.push({ items: input.items.slice(0, 1) }, { items: [] });
      break;
  }
  return inputs.map((change) => ({ ...prompt, input: { ...input, ...change } }) as Prompt);
}

describe("automatic mode of the seat client", () => {
  it("answers the same prompts in the same way as the web client", () => {
    let automatic = 0;
    for (const prompt of corpus.flatMap(variants)) {
      const answer = seat.trivialAnswer(prompt)?.output ?? null;
      expect(answer, JSON.stringify(prompt.input)).toEqual(webAnswer(prompt));
      if (answer) automatic++;
    }
    expect(automatic).toBeGreaterThan(12);
  });

  it("passes to the same stops as the two pass buttons", () => {
    const steps: StepKind[] = ["untap", "upkeep", "main1", "combatBegin", "main2", "endOfTurn"];
    const statuses = [
      ["playing", "playing", "playing", "playing"],
      ["playing", "lost", "playing", "playing"],
    ];
    for (const status of statuses)
      for (const step of steps)
        for (const active of ["player-0", "player-2", "player-3"]) {
          const players = status.map((value, index) => ({ id: `player-${index}`, status: value }));
          const view = { players, step, activePlayerId: active, stack: [] };
          const game = view as unknown as GameViewDto;
          const { selfStops } = usePhaseStopStore.getState();
          const playing = players.filter((p) => p.status === "playing").map((p) => p.id);
          expect(seat.passTo("nextStop", game, "player-0")).toEqual({
            until: { ...getPassStop(game, "player-0"), throughCombat: false },
          });
          const end = getEndTurnStop(
            playing,
            active,
            "player-0",
            selfStops,
            () => DEFAULT_OPPONENT_STOPS,
          );
          expect(seat.passTo("endTurn", game, "player-0")).toEqual({
            until: { ...end, throughCombat: true },
          });
        }
  });
});
