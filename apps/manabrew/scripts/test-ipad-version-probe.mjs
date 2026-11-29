import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const workerSource = await readFile(new URL("../public/offline-sw.js", import.meta.url), "utf8");
const installed = "1".repeat(20);
const latest = "2".repeat(20);
const origin = "https://offline.local";
async function probe({ hint = latest, oldManifest = false, htmlFallback = false, offline = false, query = "", path = "/play", missingIndex = false, missingManifest = false } = {}) {
  const handlers = new Map(), requests = [];
  const cache = { match: async path => path === "/offline-ready.json" ? new Response(installed)
    : path === "/index.html" && !missingIndex ? new Response("CACHED APP")
    : path === "/offline-assets.json" && !missingManifest ? new Response(JSON.stringify({version:installed, files:[]})) : null };
  const caches = {
    open: async name => name === "manabrew-ipad-selected-release-v1"
      ? { match: async () => new Response(installed) } : cache,
    keys: async () => ["manabrew-ipad-offline-" + installed],
  };
  runInNewContext(workerSource, {
    self: { location: { origin }, addEventListener: (name, fn) => handlers.set(name, fn) },
    caches, URL, Headers, Response, AbortController, setTimeout, clearTimeout,
    fetch: async (request, init) => {
      requests.push(request);
      if (offline) throw Error("offline");
      if (typeof request !== "string") return new Response("NETWORK APP");
      if (request.startsWith("/offline-version.json")) {
        return oldManifest ? (htmlFallback ? new Response("<html>SPA</html>") : new Response("", {status:404})) : new Response(JSON.stringify({version:hint}));
      }
      if (request.startsWith("/offline-assets.json")) {
        if (oldManifest) return new Response(JSON.stringify({version:latest}));
        return new Promise((_, reject) => {
          if (init?.signal?.aborted) reject(Error("aborted"));
          else init?.signal?.addEventListener("abort", () => reject(Error("aborted")));
        });
      }
      throw Error("Unexpected request");
    },
  });
  let response;
  handlers.get("fetch")({
    request: {method:"GET", mode:"navigate", url:origin+path+query},
    respondWith: p => {response=p},
  });
  return { response: await response, requests };
}
let result=await probe();
assert.equal(result.response.status,302,"Tiny version hint must find an update despite an unresponsive full manifest");
assert.equal(result.response.headers.get("Location"),origin+"/offline-setup.html?update=1&entry=play");
assert.equal(result.requests.length,1,"Do not fetch a full manifest merely to compare versions");
assert.match(result.requests[0],/^\/offline-version\.json\?/);
result=await probe({hint:installed});
assert.equal(await result.response.text(),"CACHED APP");
result=await probe({oldManifest:true});
assert.equal(result.response.status,302,"Older deployments without the hint must retain the update path");
result=await probe({oldManifest:true, htmlFallback:true});
assert.equal(result.response.status,302,"Older SPA fallback responses must also retain the update path");
result=await probe({offline:true});
assert.equal(await result.response.text(),"CACHED APP");
result=await probe({query:"?use-installed=1"});
assert.equal(await result.response.text(),"CACHED APP");
assert.equal(result.requests.length,0,"Explicit old-release fallback must not loop");
for (const missing of [{missingIndex:true},{missingManifest:true}]) {
  result=await probe({path:"/play/offline/constructed",...missing});
  assert.equal(result.response.status,302,"Incomplete selected release must not open another app build");
  assert.equal(result.response.headers.get("Location"),origin+"/offline-setup.html?update=1&entry=play&repair=1");
  assert.equal(result.requests.length,0,"Do not fall through to a network app with the old release selected");
}
const fixture = await mkdtemp(join(tmpdir(),"manabrew-release-hint-"));
try {
  for (const file of ["index.html","config.js","offline-sw.js","offline-setup.html","manifest.webmanifest"]) {
    await writeFile(join(fixture,file),"fixture-"+file);
  }
  const generator = fileURLToPath(new URL("./generate-offline-assets.mjs",import.meta.url));
  const run = () => JSON.parse(execFileSync(process.execPath,[generator,fixture],{encoding:"utf8"}));
  const first = run();
  assert.equal(JSON.parse(await readFile(join(fixture,"offline-version.json"),"utf8")).version,first.version);
  assert.equal(run().version,first.version,"Hint must not change its own content-addressed release");
  await writeFile(join(fixture,"config.js"),"changed");
  const second = run();
  assert.notEqual(second.version,first.version);
  const manifest=JSON.parse(await readFile(join(fixture,"offline-assets.json"),"utf8"));
  assert.equal(JSON.parse(await readFile(join(fixture,"offline-version.json"),"utf8")).version,manifest.version);
  assert(!manifest.files.some(file=>file.url.includes("offline-version.json")));
} finally { await rm(fixture,{recursive:true,force:true}); }
console.log("IPAD_LIGHTWEIGHT_VERSION_PROBE_PASS");
