import { seatObserverInit } from "./seat-observer.mjs";
import { browsingDialog, classifyEnd, observeEnd, progressKey } from "./four-player-ui-driver.mjs";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");

const origin = process.argv[2] ?? "http://127.0.0.1:8088";
const player = process.argv[3] ?? "Arahbo, Roar of the World";
const opponent = process.argv[4] ?? "Rin and Seri, Inseparable";
const context = await chromium.launchPersistentContext(
  process.env.MANABREW_TEST_PROFILE ?? "/tmp/manabrew-ipad-four-player-ui",
  {
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
    ...(process.env.MANABREW_TEST_USER_AGENT
      ? { userAgent: process.env.MANABREW_TEST_USER_AGENT }
      : {}),
    viewport: { width: 1180, height: 820 },
    hasTouch: true,
    isMobile: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      ...(process.env.MANABREW_TEST_V8_FLAGS
        ? ["--js-flags=" + process.env.MANABREW_TEST_V8_FLAGS]
        : []),
      ...(process.env.MANABREW_TEST_HOST_RESOLVER_RULES
        ? ["--host-resolver-rules=" + process.env.MANABREW_TEST_HOST_RESOLVER_RULES]
        : []),
    ],
    serviceWorkers: "allow",
  },
);
// The telemetry ring records the last answered decision, not the current
// prompt. Observe the actual read-only seat frames used by the board.
await context.addInitScript({
  content: seatObserverInit(() => {
    const NativeWorker = window.Worker;
    window.__fourPlayerPrompt = null;
    window.__fourPlayerTrace = {
      board: null,
      events: [],
      failures: [],
      loopGuards: [],
      frames: 0,
      decisions: 0,
    };
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        const trace = window.__fourPlayerTrace;
        if (String(url).includes("forge-engine.worker")) {
          this.addEventListener("error", (event) =>
            trace.failures.push(event.message || "worker error"),
          );
          this.addEventListener("messageerror", () => trace.failures.push("worker messageerror"));
          this.addEventListener("message", ({ data }) => {
            if (data?.type !== "event") return;
            if (
              ["game:over", "game:forced_end", "game:error", "forge:engine_crash"].includes(
                data.event,
              )
            )
              trace.events.push(data.event);
            if (data.event === "forge:decision") trace.decisions++;
            if (data.event === "forge:log" && /loop[ -]?guard/i.test(data.payload?.text ?? ""))
              trace.loopGuards.push(data.payload.text.slice(0, 250));
          });
        }
        if (!String(url).includes("seat-reader")) return;
        observeSeatReader(this, (message) => {
          try {
            trace.frames++;
            if (message.kind === "error") trace.failures.push(message.error?.code ?? "seat error");
            if (message.kind === "state" && message.state?.gameView) {
              const v = message.state.gameView;
              trace.board = {
                turn: v.turn,
                step: v.step,
                activePlayerId: v.activePlayerId,
                gameOver: v.gameOver,
                winnerId: v.winnerId,
                players: v.players?.map(({ id, name, life, status }) => ({
                  id,
                  name,
                  life,
                  status,
                })),
              };
            }
            if (message.kind === "prompt") {
              window.__fourPlayerPrompt = {
                id: message.prompt?.promptId ?? null,
                type: message.prompt?.input?.type ?? null,
              };
            }
          } catch {
            /* not a seat prompt */
          }
        });
      }
    };
  }),
});
const page = context.pages()[0] ?? (await context.newPage());
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("crash", () => errors.push("browser page crashed"));
page.on("console", (message) => {
  if (/loop[ -]?guard/i.test(message.text())) {
    errors.push("loop guard: " + message.text().slice(0, 250));
  }
});

const state = () =>
  page.evaluate(() => {
    const body = document.body.innerText;
    const prompt = window.__fourPlayerPrompt;
    const life = [
      ...body.matchAll(
        /Inspect (you|Forge AI|Forge bot(?: \d+)?|Brewy bot(?: \d+)?), (-?\d+) life/g,
      ),
    ].map((m) => ({
      name: m[1] === "you" ? "You" : m[1],
      amount: Number(m[2]),
      eliminated: false,
    }));
    // A player can lose to commander damage or poison despite positive life.
    for (const row of body.matchAll(
      /\b(You|Forge AI|Forge bot(?: \d+)?|Brewy bot(?: \d+)?): (-?\d+) life \(eliminated\)/g,
    )) {
      const existing = life.find((seat) => seat.name === row[1]);
      if (existing) existing.eliminated = true;
      else life.push({ name: row[1], amount: Number(row[2]), eliminated: true });
    }
    return {
      ...window.__fourPlayerTrace,
      prompt,
      playing: body.includes("Game board controls"),
      offline: !navigator.onLine,
      path: location.pathname,
      type: prompt?.type ?? null,
      promptId: prompt?.id ?? null,
      hand: Number((body.match(/Your hand, (\d+) cards?/) ?? [])[1] ?? 0),
      step: (body.match(/current step ([^\n]+)/) ?? [])[1] ?? null,
      life,
      tail: body.slice(-450),
    };
  });

const touch = (x, y) => page.touchscreen.tap(x, y);
const start = Date.now();
let actions = 0;
let discards = 0;
let passes = 0;
let reveals = 0;
let modalConfirms = 0;
let terminal = null;
let terminalSince = null;
let idleSince = Date.now();
let lastProgress = null;
let dialogDismissals = 0;
const key = async (value) => {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press(value);
};
async function dismissBrowsingDialog() {
  const dialog = page.getByRole("dialog").filter({ visible: true });
  if (!(await dialog.count())) return false;
  if ((await dialog.count()) !== 1) throw new Error("Ambiguous active dialog");
  const title = await dialog
    .getByRole("heading", { level: 2 })
    .first()
    .textContent({ timeout: 2000 })
    .catch(() => "");
  const close = dialog.getByRole("button", { name: "Close dialog", exact: true });
  const inspector = dialog.locator('section[aria-label^="Inspect "]');
  const inspectorLabel =
    (await inspector.count()) === 1 ? await inspector.getAttribute("aria-label") : null;
  if (!browsingDialog(title?.trim(), inspectorLabel, (await close.count()) === 1))
    throw new Error(
      "Unhandled required/unknown dialog: " + (title || (await dialog.innerText()).slice(0, 250)),
    );
  await close.click({ timeout: 5000 });
  await dialog.waitFor({ state: "hidden", timeout: 5000 });
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  dialogDismissals++;
  console.log("FOUR_PLAYER_DIALOG_DISMISSED", JSON.stringify({ title, dialogDismissals }));
  return true;
}

try {
  await context.setOffline(true);
  await page.goto(origin + "/play/offline/constructed", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: new RegExp("^" + player.split(",")[0]) })
    .first()
    .click();
  await page.getByRole("button", { name: /^Choose deck for Bot 1$/ }).click();
  await page
    .getByRole("button", { name: new RegExp("^" + opponent.split(",")[0]) })
    .first()
    .click();
  // Since 3.80, a Commander pod is configured in the roster, not after Fight.
  await page.getByRole("button", { name: /^Add bot$/ }).click();
  await page
    .getByRole("button", { name: /^(?:Jetmir, Nexus of Revels|Gahiji, Honored One)/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Add bot$/ }).click();
  await page
    .getByRole("button", { name: /^Anowon, the Ruin Thief/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: /^Fight!?$/ })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Fight!?$/ })
    .click();
  // 3.81's Keep/Mulligan buttons are native Pixi controls, not old DOM
  // uppercase KEEP. Space is the real configured confirm keyboard action.
  await page.waitForFunction(
    () =>
      document.body.innerText.includes("Game board controls") &&
      window.__fourPlayerPrompt?.type === "mulligan",
    null,
    { timeout: 180000 },
  );
  await key("Space");
  await page.waitForFunction(() => window.__fourPlayerPrompt?.type === "chooseAction", null, {
    timeout: 110000,
  });
  for (let index = 0; index < 1200; index++) {
    const current = await state();
    if (!current.offline) throw new Error("Browser connected during offline game");
    if (errors.length) throw new Error("Browser failure: " + JSON.stringify(errors));
    const end = observeEnd(current, terminalSince, Date.now());
    terminalSince = end.since;
    const outcome = end.outcome;
    if (["failed", "loop-guard", "terminal-timeout"].includes(outcome))
      throw new Error(
        "Non-natural conclusion (" + outcome + "): " + JSON.stringify({ end, current }),
      );
    if (outcome === "natural") {
      const winner = current.board.players.find((p) => p.id === current.board.winnerId);
      terminal = {
        winner: winner.name,
        eliminated: current.board.players.filter((p) => p.status === "lost").map((p) => p.name),
        snapshot: current,
      };
      const menu = page
        .getByRole("button", { name: /^RETURN TO MENU$/i })
        .filter({ visible: true });
      // Pixi exposes its accessibility controls on keyboard navigation; touch
      // does not guarantee a persistent native button in the DOM. Activate
      // the actual keyboard path, not a synthetic Pixi or engine callback.
      await page.keyboard.press("Tab");
      await page.waitForTimeout(500);
      const resultA11y = await page.evaluate(() =>
        Array.from(document.querySelectorAll("[aria-label],[title]"))
          .map((el) => el.getAttribute("aria-label") || el.getAttribute("title"))
          .filter((label) => /game over|return to menu|won on turn/i.test(label ?? ""))
          .slice(0, 20),
      );
      console.log(
        "FOUR_PLAYER_NATURAL_END",
        JSON.stringify({
          winner: terminal.winner,
          actions,
          decisions: current.decisions,
          board: current.board,
          events: current.events,
          resultA11y,
        }),
      );
      const screenshot = process.env.MANABREW_FULLGAME_SCREENSHOT;
      if (screenshot) await page.screenshot({ path: screenshot + ".initial.png" });
      await page.waitForTimeout(5100);
      const finalScene = await state();
      if (
        !finalScene.playing ||
        !finalScene.offline ||
        classifyEnd(finalScene) !== "natural" ||
        errors.length ||
        progressKey(finalScene) !== progressKey(current)
      )
        throw new Error("Final result did not persist cleanly: " + JSON.stringify(finalScene));
      const activePreviews = await page
        .locator("[data-card-preview]")
        .filter({ visible: true })
        .count();
      const closePreviewControls = await page
        .getByRole("button", { name: "Close card preview", exact: true })
        .filter({ visible: true })
        .count();
      console.log("RESULT_PREVIEW_CHECK", JSON.stringify({ activePreviews, closePreviewControls }));
      if (activePreviews || closePreviewControls)
        throw new Error("Card preview obscures terminal result");
      if (screenshot) await page.screenshot({ path: screenshot });
      const resultControlExposed = (await menu.count()) === 1;
      const returnRoute = resultControlExposed ? "accessible-button" : "keyboard";
      // PromptLayer's documented game-over primary action requires modalOpen.
      // Enter is a real UI action even if the Pixi DOM mirror is absent.
      if (resultControlExposed) await menu.click({ timeout: 5000 });
      else await key("Enter");
      await page.waitForURL((url) => url.pathname === "/play", { timeout: 12000 });
      await page
        .getByRole("heading", { name: "Ready to play?", exact: true })
        .waitFor({ state: "visible", timeout: 12000 });
      await page
        .getByRole("region", { name: "Play modes", exact: true })
        .waitFor({ state: "visible", timeout: 12000 });
      const returned = await state();
      if (returned.playing || !returned.offline || errors.length)
        throw new Error("Offline menu return failed: " + JSON.stringify(returned));
      if (screenshot) await page.screenshot({ path: screenshot + ".menu.png" });
      console.log(
        "FOUR_PLAYER_FULL_GAME_COMPLETE",
        JSON.stringify({
          player,
          opponent,
          winner: terminal.winner,
          eliminated: terminal.eliminated,
          actions,
          passes,
          discards,
          reveals,
          modalConfirms,
          dialogDismissals,
          resultA11y,
          resultControlExposed,
          returnRoute,
          elapsedSeconds: Math.round((Date.now() - start) / 1000),
          terminal: terminal.snapshot,
          resultPersistedForSeconds: 5,
          returnedToMenu: true,
          menuPath: returned.path,
          errors,
        }),
      );
      if (errors.length) process.exitCode = 1;
      break;
    }
    const now = Date.now();
    const fingerprint = progressKey(current);
    if (fingerprint !== lastProgress) {
      idleSince = now;
      lastProgress = fingerprint;
    }
    if (now - start > Number(process.env.MANABREW_FULLGAME_LIMIT_MS ?? 720000))
      throw new Error(
        "Four-player time budget exhausted (not a freeze diagnosis): " + JSON.stringify(current),
      );
    if (now - idleSince >= 45000)
      throw new Error("No semantic progress for 45s; cause unproven: " + JSON.stringify(current));
    if (outcome === "settling") {
      await page.waitForTimeout(200);
      continue;
    }
    if (
      ["chooseAction", "chooseBlockers", "chooseAttackers"].includes(current.type) &&
      (await dismissBrowsingDialog())
    )
      continue;
    if (!current.playing) {
      throw new Error("Returned to game menu without a terminal life total");
    } else if (current.type === "chooseCards" && current.step === "Cleanup" && current.hand > 7) {
      // The current 3.81 Pixi card modal displays three columns at this
      // 1180x820 viewport; its first tile is centred at (330, 270).
      // A real touch followed by the user-facing Enter confirmation was
      // verified to advance the offline Forge decision journal.
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll("canvas")].some(
            (canvas) => canvas.width === 1180 && canvas.height === 820,
          ),
        null,
        { timeout: 15000 },
      );
      await page.waitForTimeout(450);
      const excess = current.hand - 7;
      if (excess > 6) throw new Error("Cleanup needs more selections than visible cards");
      for (let selected = 0; selected < excess; selected++) {
        await touch([330, 590, 850][selected % 3], selected < 3 ? 270 : 610);
        await page.waitForTimeout(200);
      }
      await key("Enter");
      discards++;
    } else if (current.type === "chooseCards") {
      // A game effect can ask the human to choose cards outside the cleanup
      // discard phase. Pixi exposes each selectable card as an accessibility
      // button whose label is "Activate to select this card". Keep using the
      // real UI; never synthesize an engine response or inspect hidden cards.
      const skip = page.getByRole("button", { name: /^SKIP$/ });
      if (await skip.count()) {
        await key("Enter");
      } else {
        const available = page.locator('button[aria-label="Activate to select this card"]');
        if (await available.count()) {
          await available.first().click();
          // The keyboard shortcut must confirm the selection, not activate
          // the now-focused card a second time.
          await page.evaluate(() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          });
        }
        await key("Enter");
      }
      modalConfirms++;
    } else if (
      [
        "revealCards",
        "reorder",
        "chooseBoolean",
        "chooseFromSelection",
        "scry",
        "chooseColor",
        "chooseDamageAssignmentOrder",
        "chooseCombatDamageAssignment",
        "diceRolled",
      ].includes(current.type)
    ) {
      // These prompts have an Enter confirmation in PromptLayer; choices that
      // need more input remain blocked and trigger the idle guard below.
      await key("Enter");
      if (current.type === "revealCards") reveals++;
      modalConfirms++;
    } else if (current.type === "chooseAction" || current.type === "chooseBlockers") {
      // The priority cluster moves as the board and viewport change. Space
      // is the real pass-priority binding (also confirms empty blockers).
      await key("Space");
      passes++;
    } else if (current.type === "chooseAttackers") {
      // Space does not confirm an empty attack assignment. Use the actual
      // accessible Pass control exposed by PromptButton, not a fixed point.
      const pass = page.getByRole("button", { name: /^Pass$/i }).filter({ visible: true });
      if ((await pass.count()) === 1) {
        await pass.click({ timeout: 5000 });
        passes++;
      } else {
        // The previous prompt can remain visible during engine computation.
        // Wait for the next observed frame/control, not an unrelated board tap.
        await page.waitForTimeout(500);
      }
    } else {
      throw new Error("Unhandled Pixi action " + current.type + ": " + current.tail);
    }
    actions++;
    await page.waitForTimeout(190);
    const updated = await state();
    if (actions % 50 === 0) {
      console.log(
        "FOUR_PLAYER_PROGRESS",
        JSON.stringify({
          actions,
          elapsedSeconds: Math.round((Date.now() - start) / 1000),
          promptId: updated.promptId,
          step: updated.step,
          life: updated.life,
          turn: updated.board?.turn,
          frames: updated.frames,
          decisions: updated.decisions,
        }),
      );
    }
    if (index === 1199)
      throw new Error("Four-player action limit reached: " + JSON.stringify(current));
  }
  if (!terminal) throw new Error("No natural four-player Commander conclusion");
} catch (error) {
  console.error(
    "FOUR_PLAYER_FAILURE",
    JSON.stringify({
      message: error.message,
      actions,
      dialogDismissals,
      errors,
      state: await state().catch(() => null),
    }),
  );
  if (process.env.MANABREW_FULLGAME_SCREENSHOT)
    await page
      .screenshot({ path: process.env.MANABREW_FULLGAME_SCREENSHOT + ".failure.png" })
      .catch(() => {});
  throw error;
} finally {
  await context.close();
}
