import { describe, expect, it } from "vitest";
import { bindBrowserBotAuthentication, browserBotDevice } from "./browserBotIdentity";

describe("browser bot device ownership", () => {
  it("uses a stable, separately scoped proof for a bot on the same browser", async () => {
    const device = "test-human-device-0123456789abcdef";
    const proof = await browserBotDevice(device, "room-a", "bot-a");
    expect(proof).toMatch(/^[a-f0-9]{64}$/);
    expect(proof).not.toBe(device);
    expect(await browserBotDevice(device, "room-a", "bot-a")).toBe(proof);
    expect(await browserBotDevice(device, "room-b", "bot-a")).not.toBe(proof);
    expect(await browserBotDevice(device, "room-a", "bot-b")).not.toBe(proof);
    expect(
      await browserBotDevice("test-other-device-0123456789abcdef", "room-a", "bot-a"),
    ).not.toBe(proof);
    expect(await browserBotDevice(undefined, "room-a", "bot-a")).toBeUndefined();
  });

  it("only augments the authentication frame and retains the existing proof fields", () => {
    const wire = JSON.stringify({
      type: "Authenticate",
      service: true,
      username: "bot-a",
      identity: { token: "test-token" },
    });
    expect(JSON.parse(bindBrowserBotAuthentication(wire, "test-derived-proof"))).toEqual({
      type: "Authenticate",
      service: true,
      username: "bot-a",
      identity: { token: "test-token", device: "test-derived-proof" },
    });
    expect(bindBrowserBotAuthentication(wire, undefined)).toBe(wire);
    const ping = JSON.stringify({ type: "Ping" });
    expect(bindBrowserBotAuthentication(ping, "test-derived-proof")).toBe(ping);
  });
});
