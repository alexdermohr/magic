// Exercise actual Pixi priority controls against Forge WebImage in a real browser.
// BASE=http://127.0.0.1:5199 HEADED=1 node tests/e2e-ui/forge-wasm-autopass.mjs
import { chromium } from "playwright";
import { launchOpts } from "../e2e-ironsmith/lib.mjs";
import assert from "node:assert/strict";
const base = process.env.BASE ?? "http://127.0.0.1:5199";
const origin = new URL(base).origin;
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname),
  "Use an isolated local dev server",
);
const expected = "candidate";
const format = process.env.FORMAT ?? "Commander";
const deck = process.env.DECK ?? (format === "Standard" ? "Izzet Lessons" : "Animar");
const aiDeck =
  process.env.AI_DECK ?? (format === "Standard" ? "Esper Pixie" : "Kaalia of the Vast");
const browser = await chromium.launch({ ...launchOpts(), headless: false });
const context = await browser.newContext({
  viewport: { width: 1180, height: 820 },
  serviceWorkers: "block",
});
const page = await context.newPage();
let errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
await context.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (
    u.origin === origin &&
    !/^\/(?:hub-api|spellbook-api|edhrec-api|scryfall-symbols|cubecobra-download|api|auth)(?:\/|$)/.test(
      u.pathname,
    )
  )
    return route.continue();
  return route.abort();
});
if (context.routeWebSocket)
  await context.routeWebSocket("**/*", (ws) => {
    if (new URL(ws.url()).host === new URL(origin).host) ws.connectToServer();
    else ws.close();
  });
await page.addInitScript(() => {
  localStorage.setItem(
    "manabrew.promptPreferences",
    JSON.stringify({
      state: { show: {}, fullControl: false, confirmPassWithMana: false },
      version: 0,
    }),
  );
});
const sleep = (ms) => page.waitForTimeout(ms);
async function read() {
  return page.evaluate(() => {
    const s = window.__gameStore?.getState(),
      p = s?.currentPrompt,
      v = s?.gameView;
    return {
      inGame: !!v,
      waiting: s?.isWaitingForResponse,
      promptId: p?.promptId,
      type: p?.input?.type,
      step: v?.step,
      turn: v?.turn,
      me: s?.myPlayerSlot,
      active: v?.activePlayerId,
      stack: v?.stack?.length ?? 0,
      dead:
        p?.input?.type === "chooseAction" &&
        p.input.actions.every((a) => a.type === "activateAbility" && a.isManaAbility),
      actions: p?.input?.type === "chooseAction" ? p.input.actions.length : 0,
      passes: window.__probePasses ?? [],
      engine: (window.__engineDecisions ?? []).length,
    };
  });
}
async function waitState(pred, ms) {
  const stop = Date.now() + ms;
  let s;
  while (Date.now() < stop) {
    s = await read();
    if (pred(s)) return s;
    await sleep(100);
  }
  throw Error("State deadline " + JSON.stringify(s));
}
try {
  await page.goto(base + "/play/offline/constructed", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  const terms = page.getByRole("button", { name: /Dismiss terms notice/i });
  if (await terms.count()) await terms.first().click();
  await page.getByRole("button", { name: format, exact: true }).click({ timeout: 30000 });
  const deckButton = (name) =>
    page
      .getByRole("button", {
        name: new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
      })
      .first();
  const first = deckButton(deck);
  await first.click({ timeout: 45000 });
  const bot = page.getByRole("button", { name: /^Choose deck for Bot 1$/ });
  if (await bot.count()) await bot.first().click();
  await deckButton(aiDeck).click({ timeout: 30000 });
  const fight = page.getByRole("button", { name: /^Fight!?$/ }).first();
  await fight.click({ timeout: 30000 });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Fight!?$/ })
    .click({ timeout: 30000 });
  await page.waitForFunction(() => !!window.__gameStore?.getState()?.currentPrompt, null, {
    timeout: 120000,
  });
  await page.evaluate(() => {
    const store = window.__gameStore;
    const original = store.getState().respond;
    window.__probePasses = [];
    window.__probeManual = false;
    store.setState({
      respond: async (output) => {
        if (output.type === "pass") {
          const s = store.getState(),
            p = s.currentPrompt,
            v = s.gameView;
          window.__probePasses.push({
            id: p?.promptId,
            step: v?.step,
            turn: v?.turn,
            stack: v?.stack?.length ?? 0,
            dead:
              p?.input?.type === "chooseAction" &&
              p.input.actions.every((a) => a.type === "activateAbility" && a.isManaAbility),
            until: output.until ?? null,
            exhaustStack: output.exhaustStack ?? false,
            manual: window.__probeManual,
            at: performance.now(),
          });
        }
        return original(output);
      },
    });
  });
  // Existing dev-store setup seam is used only for the initial acknowledgments.
  // The actual automatic priority response is not driven by this test.
  const setupDeadline = Date.now() + 90000;
  let seenAction = false,
    setupIds = new Set();
  while (Date.now() < setupDeadline) {
    const s = await read();
    if (s.type === "chooseAction" && !s.waiting) {
      seenAction = true;
      break;
    }
    if (s.type && !s.waiting && !setupIds.has(s.promptId)) {
      setupIds.add(s.promptId);
      const kind = await page.evaluate(() => {
        const s = window.__gameStore.getState(),
          p = s.currentPrompt;
        const outputs = {
          mulligan: { type: "mulliganDecision", keep: true },
          chooseStartingPlayer: {
            type: "chooseStartingPlayerDecision",
            playerId: s.myPlayerSlot ?? p.decidingPlayerId,
          },
          diceRolled: { type: "diceRolledAcknowledged" },
          revealCards: { type: "revealCardsAcknowledged" },
        };
        if (outputs[p.input.type]) {
          void s.respond(outputs[p.input.type]);
          return p.input.type;
        }
        return null;
      });
      if (!kind) throw Error("Unknown setup prompt: " + s.type);
    }
    await sleep(100);
  }
  assert(seenAction, "no chooseAction after initial setup");
  console.log("INITIAL", JSON.stringify(await read()));
  // Do not touch the board until the first actionable priority window.
  // A dead empty-stack window should actually be answered by the Pixi countdown.
  const deadline = Date.now() + 60000;
  let live, witness;
  let landChecked = false;
  while (Date.now() < deadline) {
    const s = await read();
    witness = s.passes.find((x) => x.dead && !x.manual && x.stack === 0);
    if (
      witness &&
      landChecked &&
      s.type === "chooseAction" &&
      !s.waiting &&
      !s.dead &&
      s.promptId !== witness.id
    ) {
      live = s;
      break;
    }
    if (s.type === "chooseAction" && !s.waiting && !s.dead && (!witness || !landChecked)) {
      // Exercise a legal land action through the keyboard-accessible board;
      // otherwise pass using the real keyboard binding.
      const landLabel = await page.evaluate(() => {
        const s = window.__gameStore.getState();
        const a = s.currentPrompt?.input?.actions?.find(
          (a) => a.type === "cast" && /^Play /.test(a.label ?? ""),
        );
        return a?.label ?? null;
      });
      const didLand = landLabel !== null;
      if (landLabel) {
        const board = page.getByRole("navigation", { name: "Game board controls" });
        await board.getByRole("button").first().focus();
        const hand = board.locator("summary").filter({ hasText: "Your hand" });
        if ((await hand.locator("..").getAttribute("open")) === null) await hand.click();
        const play = board.getByRole("button", { name: landLabel, exact: true }).first();
        await play.click({ timeout: 5000 });
        landChecked = true;
        console.log("ACCESSIBLE_LAND_ACTION", landLabel);
        await page.evaluate(() => document.activeElement?.blur?.());
      }
      if (!didLand) {
        await page.evaluate(() => (window.__probeManual = true));
        await page.keyboard.press("Space");
        await sleep(200);
        await page.evaluate(() => (window.__probeManual = false));
      }
    }
    if ((s.type === "chooseAttackers" || s.type === "chooseBlockers") && !s.waiting) {
      await page.keyboard.press("Space");
      await sleep(200);
    }
    await sleep(100);
  }
  assert(landChecked, "no legal land action exercised through the accessible board");
  assert(witness, "no genuine automatic empty-stack pass observed");
  assert.equal(witness.until, null, "automatic pass unexpectedly armed an engine-held phase yield");
  assert.equal(witness.exhaustStack, false);
  assert(live, "later actionable prompt was not reached");
  await sleep(2200);
  const held = await read();
  assert.equal(held.promptId, live.promptId, "actionable window did not remain open");
  assert(!held.waiting, "actionable window was automatically answered");
  assert(held.engine > 0, "not a real Forge engine run");
  assert.equal(errors.length, 0, errors.join(";"));
  // Explicit priority pass uses the actual keyboard binding; it must retain the
  // existing phase-target behavior whenever the current stack is empty.
  let manual = null;
  if (held.stack === 0) {
    await page.evaluate(() => {
      window.__probeManual = true;
      document.activeElement?.blur?.();
    });
    await page.keyboard.press("Space");
    const next = await waitState(
      (s) => s.passes.some((x) => x.manual && x.id === held.promptId),
      5000,
    );
    manual = next.passes.find((x) => x.manual && x.id === held.promptId);
    assert(manual.until, "explicit pass lost phase target");
    const post = await waitState(
      (s) => s.promptId != null && s.promptId !== held.promptId && !s.waiting,
      30000,
    );
    // A new stack object can interrupt an explicit hold. Empty-stack priority
    // before the selected phase on the same turn must not.
    const order = [
      "untap",
      "upkeep",
      "draw",
      "main1",
      "combatBegin",
      "combatDeclareAttackers",
      "combatDeclareBlockers",
      "combatFirstStrikeDamage",
      "combatDamage",
      "combatEnd",
      "main2",
      "endOfTurn",
      "cleanup",
    ];
    if (
      post.turn === held.turn &&
      post.active === manual.until.playerId &&
      post.type === "chooseAction" &&
      post.stack === 0
    ) {
      const phase = order.indexOf(post.step),
        target = order.indexOf(manual.until.phase);
      if (phase >= 0 && target >= 0 && order.indexOf(held.step) < target)
        assert(phase >= target, "explicit phase yield did not reach its target");
    }
  }
  console.log(
    "AUTOPASS_RESULT",
    JSON.stringify({
      expected,
      witness,
      actionable: { id: live.promptId, step: live.step, turn: live.turn, actions: live.actions },
      manual,
      forgeDecisions: held.engine,
      errors,
    }),
  );
} catch (e) {
  console.log(
    "AUTOPASS_FAILURE",
    JSON.stringify({
      expected,
      error: String(e),
      state: await read().catch(() => null),
      body: (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 1600),
      errors,
    }),
  );
  throw e;
} finally {
  await browser.close();
}
