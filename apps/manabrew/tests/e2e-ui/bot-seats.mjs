import assert from "node:assert/strict";
import { chromium } from "playwright";
import { launchOpts, uniqueName, pickPreset, deckButton } from "../e2e-ironsmith/lib.mjs";

const base = process.env.BASE || "http://127.0.0.1:52181";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) {
  throw new Error("Run this regression against an isolated loopback client and relay.");
}
const relayHost = process.env.RELAY_HOST || "localhost";
if (!["localhost", "127.0.0.1"].includes(relayHost)) {
  throw new Error("This test must not connect to a shared relay.");
}
const browser = await chromium.launch(launchOpts());
const errors = [];
const roomName = uniqueName("BotSeats");
const pages = [];
async function player() {
  const page = await (
    await browser.newContext({ viewport: { width: 1400, height: 900 } })
  ).newPage();
  pages.push(page);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    ({ host, port }) => {
      window.__MANABREW_RUNTIME__ = { relay: { host, port, password: "forge" } };
    },
    { host: relayHost, port: Number(process.env.RELAY_PORT || 52182) },
  );
  await page.routeWebSocket(/^wss?:\/\//, (socket) => {
    const url = new URL(socket.url());
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") socket.connectToServer();
    else socket.close();
  });
  await page.goto(base + "/lobby", { waitUntil: "domcontentloaded" });
  const setup = page.getByRole("button", { name: /Set up a table/i }).first();
  await setup.waitFor({ timeout: 60000 });
  for (let i = 0; i < 80 && (await setup.isDisabled()); i++) await page.waitForTimeout(250);
  assert.equal(await setup.isEnabled(), true, "local relay connection");
  return page;
}

async function room(page) {
  return page.evaluate(async () => {
    const { useServerStore } = await import("/src/stores/useServerStore.ts");
    return useServerStore.getState().currentRoom;
  });
}
async function waitRoom(page, predicate, label) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const current = await room(page);
    if (current && predicate(current)) return current;
    await page.waitForTimeout(100);
  }
  throw new Error(label + ": " + JSON.stringify((await room(page))?.players));
}
const ready = (r) => r.players.every((p) => p.ready && p.connected && p.selected_deck_name);
const identity = (r) => r.players.map((p) => p.username);
const deckNames = (r) => r.players.map((p) => p.selected_deck_name);
const unchanged = (a, b) => assert.deepEqual(identity(a), identity(b));
try {
  const host = await player();
  await host
    .getByRole("button", { name: /Set up a table/i })
    .first()
    .click();
  await host
    .locator("summary", { hasText: /Engine/i })
    .first()
    .click();
  await host
    .locator("details")
    .filter({ hasText: /Engine/i })
    .getByRole("button", { name: /Manabrew's own engine/i })
    .click();
  await host.locator("#room-format").click();
  await host
    .getByRole("menuitem", { name: /Commander$/ })
    .first()
    .click();
  await host.getByRole("button", { name: /^4$/ }).first().click();
  await host.locator("#table-name").fill(roomName);
  await host
    .getByRole("button", { name: /^Create table$/i })
    .last()
    .click();
  await deckButton(host).waitFor({ timeout: 60000 });
  await pickPreset(host, () => deckButton(host).click(), "Animar");
  const started = await waitRoom(host, (r) => r.players.length === 1 && ready(r), "host ready");
  assert.equal(started.max_players, 4);
  console.log("HOST_READY", deckNames(started));
  const guest = await player();
  await guest.evaluate(async (id) => {
    const { useServerStore } = await import("/src/stores/useServerStore.ts");
    await useServerStore.getState().joinRoom(id);
  }, started.room_id);
  await deckButton(guest).waitFor({ timeout: 30000 });
  await pickPreset(guest, () => deckButton(guest).click(), "Kasla");
  await guest.getByRole("button", { name: /^Ready up$/i }).click();
  const humans = await waitRoom(
    host,
    (r) => r.players.length === 2 && ready(r),
    "human guests ready",
  );
  assert.equal(humans.players.filter((p) => !p.is_bot).length, 2);
  assert.equal(
    await guest.getByRole("button", { name: /Fill open seats with random bots/i }).count(),
    0,
  );
  await host.getByRole("button", { name: /Add random bot to seat 3/i }).click();
  const first = await waitRoom(
    host,
    (r) => r.players.length === 3 && ready(r),
    "single random bot",
  );
  assert.deepEqual(identity(first).slice(0, 2), identity(humans));
  assert.equal(new Set(deckNames(first)).size, 3);
  assert.equal(first.players[2].is_bot, true);
  console.log("SINGLE_RANDOM", deckNames(first));
  await host.getByRole("button", { name: /Fill open seats with random bots/i }).click();
  const full = await waitRoom(host, (r) => r.players.length === 4 && ready(r), "random fill");
  assert.deepEqual(identity(full).slice(0, 3), identity(first));
  assert.equal(new Set(deckNames(full)).size, 4);
  assert.equal(
    await host.getByRole("button", { name: /Fill open seats with random bots/i }).count(),
    0,
  );
  console.log("FILL", deckNames(full));
  const old = full.players[2].selected_deck_name;
  const reroll = host.getByRole("button", { name: "Random new deck for " + old, exact: true });
  await reroll.click();
  const changed = await waitRoom(
    host,
    (r) => r.players.length === 4 && ready(r) && r.players[2].selected_deck_name !== old,
    "reroll",
  );
  unchanged(full, changed);
  assert.equal(changed.players[3].selected_deck_name, full.players[3].selected_deck_name);
  assert.deepEqual(deckNames(changed).slice(0, 2), deckNames(humans));
  assert.equal(new Set(deckNames(changed)).size, 4);
  const localBot = await host.evaluate((name) => {
    const record = JSON.parse(localStorage.getItem("manabrew.spawnedAiBots"));
    return record.bots.find((bot) => bot.username === name)?.deckName;
  }, changed.players[2].username);
  assert.equal(localBot, changed.players[2].selected_deck_name);
  const guestRoom = await waitRoom(
    guest,
    (r) => r.players.length === 4 && ready(r) && r.players[2].selected_deck_name === localBot,
    "guest observed change",
  );
  unchanged(changed, guestRoom);
  console.log("REROLL_SAME_SEAT", old, "->", localBot);
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "PASS: random seating, human safety, stable seat identity, confirmed deck persistence and remote visibility",
  );
} catch (error) {
  for (const [index, page] of pages.entries()) {
    console.error(
      "page",
      index,
      (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 1600),
    );
  }
  throw error;
} finally {
  await browser.close();
}
