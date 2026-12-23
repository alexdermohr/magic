import assert from "node:assert/strict";
import { test } from "node:test";
import { relayKey } from "./seat-client.mjs";

// The file as Commonserver serves it: the source comment, then one assignment per setting.
const COMMONSERVER = `// Shape: { relay?: { host, port, password }, designSystem?: boolean }.
window.__MANABREW_RUNTIME__ = {};

window.__MANABREW_RUNTIME__.featureFlags = { ...window.__MANABREW_RUNTIME__.featureFlags, forgeWasm: true };

window.__MANABREW_RUNTIME__.hubApiUrl = "/";

window.__MANABREW_RUNTIME__.relay = {"host":"wss://example.test/__relay","port":443,"password":"assigned"};
`;
// The file as ops/web-entrypoint.sh writes it.
const ENTRYPOINT = `window.__MANABREW_RUNTIME__ = {
  relay: { host: "example.test", port: 443, password: "with \\"quote\\" and \\\\" },
  observability: { enabled: false, collectorUrl: "", environment: "" },
};
`;

test("reads the relay key from an assigned configuration", () => {
  assert.equal(relayKey(COMMONSERVER), "assigned");
});

test("reads the relay key from an object configuration", () => {
  assert.equal(relayKey(ENTRYPOINT), 'with "quote" and \\');
});

test("a later assignment replaces the object, as in the browser", () => {
  assert.equal(relayKey(ENTRYPOINT + COMMONSERVER), "assigned");
});

test("refuses a configuration without a relay", () => {
  const withoutRelay = COMMONSERVER.split("\n").slice(0, 7).join("\n");
  for (const config of ["", withoutRelay])
    assert.throws(() => relayKey(config), { code: "siteError" });
});
