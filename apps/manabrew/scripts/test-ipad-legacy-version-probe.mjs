import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const runtime = process.env.CONTAINER_RUNTIME ?? "docker";
const image = process.env.CADDY_IMAGE ?? "caddy:2.11.7-alpine";
const root = await mkdtemp(join(tmpdir(), "manabrew-legacy-probe-"));
const config = fileURLToPath(new URL("../ops/manabrew-ipad.Caddyfile", import.meta.url));
const version = "2".repeat(20);
const oldVersion = "1".repeat(20);
const manifest = { version, files: [{ url: "/index.html", bytes: 4, sha256: "a".repeat(64) }] };
let container;
try {
  await writeFile(join(root, "index.html"), "APP");
  await writeFile(join(root, "offline-assets.json"), JSON.stringify(manifest));
  await writeFile(join(root, "offline-version.json"), JSON.stringify({ version }));
  await writeFile(join(root, "offline-sw.js"), "// worker");
  await writeFile(join(root, "offline-setup.html"), "<title>Installer</title>");
  container = execFileSync(runtime, [
    "run", "-d", "--rm", "-p", "127.0.0.1::80",
    "-v", root + ":/srv/manabrew:ro",
    "-v", config + ":/etc/caddy/Caddyfile:ro",
    "--entrypoint", "caddy", image, "run", "--config", "/etc/caddy/Caddyfile",
  ], { encoding: "utf8" }).trim();
  const address = execFileSync(runtime, ["port", container, "80/tcp"], { encoding: "utf8" }).trim();
  const origin = "http://" + address;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(origin + "/index.html")).ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const request = async path => {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    return response;
  };
  const hint = await request("/offline-assets.json?__offline_fetch=1");
  const legacy = await hint.json();
  assert.deepEqual(legacy, { version }, "Already installed worker must receive only the small version hint");
  assert.notEqual(legacy.version, oldVersion);
  assert.equal(hint.headers.get("cache-control"), "no-store");
  for (const path of ["/offline-assets.json", "/offline-assets.json?__offline_fetch=1795950000000", "/offline-assets.json?__offline_fetch=" + version]) {
    assert.deepEqual(await (await request(path)).json(), manifest, path);
  }
  for (const path of ["/offline-sw.js", "/offline-setup.html", "/offline-version.json", "/index.html"]) {
    assert.equal((await request(path)).headers.get("cache-control"), "no-store", path);
  }
  await rm(join(root, "offline-version.json"));
  assert.deepEqual(await (await request("/offline-assets.json?__offline_fetch=1")).json(), manifest,
    "Older release without a version hint must still serve its manifest");
  console.log("LEGACY_CADDY_VERSION_PROBE_PASS");
} finally {
  if (container) {
    try { execFileSync(runtime, ["rm", "-f", container], { stdio: "ignore" }); } catch {}
  }
  await rm(root, { recursive: true, force: true });
}
