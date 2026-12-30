import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const source = (path) => readFile(new URL(path, import.meta.url), "utf8");
const setup = await source("../public/offline-setup.html");
const files = {
  "/index.html": "<!doctype html><title>offline app</title>",
  "/offline-setup.html": setup
    .replace(/<form class="box" id="site-login"[\s\S]*?<\/form>/, "")
    .replace("loginNeeded = true;", "")
    .replaceAll(/\$\("site-login"\)\.hidden = \w+;/g, "")
    .replace('$("site-login").addEventListener', '$("state").addEventListener'),
  "/deck-storage-codec.js": stripTypeScriptTypes(await source("../src/lib/deckStorageCodec.ts")),
  "/offline-sw.js": await source("../public/offline-sw.js"),
  "/personal-decks.json": JSON.stringify({
    decks: [
      {
        id: "github:alexdermohr/magic:fixture",
        slug: "fixture",
        sourceHash: "a".repeat(64),
        deck: { name: "Fixture", format: "commander", cards: [], commanders: [] },
      },
    ],
  }),
  "/wasm/cardset.manifest.json": "{}",
};
assert.ok(!files["/offline-setup.html"].includes('id="site-login"'));
const installer = ["/offline-setup.html", "/offline-sw.js", "/deck-storage-codec.js"];
const version = "11111111111111111111";
const entries = Object.entries(files).map(([url, body]) => ({
  url,
  bytes: Buffer.byteLength(body),
  sha256: createHash("sha256").update(body).digest("hex"),
}));
const manifest = JSON.stringify({
  version,
  files: entries,
  totalBytes: entries.reduce((sum, file) => sum + file.bytes, 0),
});
const password = "Zugang-ä";
let session = "first";
let served = files["/offline-setup.html"];
let gate = { "X-Manabrew-Site-Access": "required" };
const refused = [];
const loaded = [];
const types = {
  html: "text/html; charset=utf-8",
  js: "application/javascript",
  json: "application/json",
};
// The rules of ops/commonserver/Caddyfile, which test_frontdoor.py checks on the real gateway.
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  for (const [name, value] of [
    ["Opener-Policy", "same-origin"],
    ["Embedder-Policy", "require-corp"],
    ["Resource-Policy", "same-origin"],
  ])
    response.setHeader("Cross-Origin-" + name, value);
  response.setHeader("Cache-Control", "no-store");
  if (pathname === "/auth/manabrew-access") {
    const given = Buffer.from(
      (request.headers.authorization ?? "").replace("Basic ", ""),
      "base64",
    ).toString();
    if (given !== "player:" + password) return response.writeHead(401).end();
    response.setHeader("Set-Cookie", `access=${session}; Path=/; HttpOnly; SameSite=Lax`);
    return response.writeHead(303, { Location: "/offline-setup.html" }).end();
  }
  const open =
    installer.includes(pathname) && !(request.headers.accept ?? "").includes("text/html");
  if (!open && !(request.headers.cookie ?? "").split("; ").includes("access=" + session)) {
    refused.push(pathname);
    return response.writeHead(401, gate).end();
  }
  const body =
    pathname === "/offline-assets.json"
      ? manifest
      : pathname === "/offline-setup.html"
        ? served
        : pathname === "/play/offline/constructed"
          ? "<!doctype html><title>Game</title>"
          : files[pathname];
  if (body === undefined) return response.writeHead(404).end();
  if (request.url.includes("__offline_fetch=" + version)) loaded.push(pathname);
  response.setHeader("Content-Type", types[pathname.split(".").at(-1)] ?? types.html);
  response.end(body);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : {}),
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({ serviceWorkers: "allow" });
  await context.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true }),
  );
  const origin = "http://127.0.0.1:" + server.address().port;
  await context.addCookies([{ name: "access", value: session, url: origin }]);
  const page = await context.newPage();
  await page.goto(origin + "/offline-setup.html");
  await page.waitForURL("**/play/offline/constructed");
  await page.goto(origin + "/offline-setup.html?setup=1");
  await page.evaluate(() => localStorage.setItem("test-own-deck", "kept"));
  const stored = () =>
    page.evaluate(async () => {
      const names = (await caches.keys()).sort();
      const sizes = await Promise.all(
        names.map(async (name) => (await (await caches.open(name)).keys()).length),
      );
      return JSON.stringify([names, sizes, localStorage.getItem("test-own-deck")]);
    });
  const before = await stored();

  session = "second";
  served = setup;
  await page.goto(origin + "/offline-setup.html");
  await page.locator("#site-login").waitFor({ state: "visible" });
  await page.waitForFunction(() => !document.querySelector("#play").classList.contains("disabled"));
  assert.ok(refused.includes("/offline-assets.json"));
  assert.equal(
    new URL(page.url()).pathname,
    "/offline-setup.html",
    "the login must stay on screen",
  );

  await page.locator("#site-password").fill("falsch");
  await page.locator("#site-login-send").click();
  await page.waitForFunction(() =>
    document.querySelector("#site-login-result").textContent.includes("stimmt nicht"),
  );
  assert.equal(await stored(), before, "an expired login must not touch decks or offline files");

  await page.locator("#site-password").fill(password);
  await page.locator("#site-login-send").click();
  await page.waitForURL("**/play/offline/constructed");
  assert.equal(
    await page.evaluate(async () => (await fetch("/offline-assets.json?__offline_fetch=1")).status),
    200,
  );
  assert.equal(await stored(), before);
  await page.goto(origin + "/offline-setup.html?setup=1");
  await page.waitForFunction(() =>
    document.querySelector("#state").textContent.includes("vollständig offline"),
  );
  assert.equal(await page.locator("#site-login").isVisible(), false);

  // One file is gone from storage. Without access nothing may start, afterwards only it is loaded.
  await page.evaluate(async (name) => {
    await (await caches.open(name)).delete("/personal-decks.json");
  }, "manabrew-ipad-offline-" + version);
  session = "third";
  loaded.length = refused.length = 0;
  await page.goto(origin + "/offline-setup.html");
  await page.locator("#site-login").waitFor({ state: "visible" });
  await page.waitForFunction(() =>
    document.querySelector("#state").textContent.includes("Download erforderlich"),
  );
  assert.equal(await page.locator("#prepare").isDisabled(), true);
  assert.equal(
    await page.evaluate(
      async (name) => (await (await caches.open(name)).match("/offline-ready.json"))?.text(),
      "manabrew-ipad-offline-" + version,
    ),
    version,
    "an expired login must not take back the installed release",
  );
  assert.ok(!refused.includes("/personal-decks.json"));
  await page.locator("#site-password").fill(password);
  await page.locator("#site-login-send").click();
  await page.waitForURL("**/play/offline/constructed");
  assert.deepEqual(loaded, ["/personal-decks.json"]);
  assert.equal(await stored(), before);

  // The same status without the gate's header is not the site login.
  gate = {};
  session = "fourth";
  await page.goto(origin + "/offline-setup.html?setup=1");
  await page.waitForFunction(() =>
    document.querySelector("#state").textContent.includes("vollständig offline"),
  );
  assert.equal(await page.locator("#site-login").isVisible(), false);
  console.log("SITE_LOGIN_PASS");
} finally {
  await browser?.close();
  server.close();
}
