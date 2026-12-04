import { describe, expect, it } from "vitest";
import { resumeReconnectDeadline, selfReconnectWindowS } from "./reconnectDeadline";

describe("selfReconnectWindowS", () => {
  it("preserves the default and honors long relay-advertised retention", () => {
    expect(selfReconnectWindowS()).toBe(120);
    expect(selfReconnectWindowS(90)).toBe(120);
    expect(selfReconnectWindowS(86_400)).toBe(86_400);
    expect(selfReconnectWindowS(NaN)).toBe(120);
    expect(selfReconnectWindowS(Infinity)).toBe(120);
    expect(selfReconnectWindowS(100_000)).toBe(86_400);
  });
});

describe("resumeReconnectDeadline", () => {
  it("excludes the time iPadOS suspended the page from an active reconnect window", () => {
    expect(resumeReconnectDeadline(120_000, 20_000, 620_000)).toBe(720_000);
  });

  it("does not restart the timer when there is no active deadline", () => {
    expect(resumeReconnectDeadline(null, 20_000, 620_000)).toBeNull();
  });

  it("never shortens the deadline when the wall clock moves backwards", () => {
    expect(resumeReconnectDeadline(120_000, 50_000, 40_000)).toBe(120_000);
  });
});
