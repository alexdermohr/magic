/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it, vi } from "vitest";

const marker = { roomId: "room-1", gameId: "game-1", isHost: false, username: "retained@1234" };
const key = "manabrew.activeMultiplayerGame";

async function boot(session: Record<string, unknown> | null = marker) {
  if (session) localStorage.setItem(key, JSON.stringify(session));
  return import("./activeGameSession");
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

describe("remote guest startup authority", () => {
  it("uses the retained original seat even without preferences", async () => {
    const resume = await boot();
    expect(resume.remoteGuestResumeAtPageLoad()).toEqual(marker);
  });

  it("does not claim a replaced or explicitly abandoned session", async () => {
    const resume = await boot();
    resume.beginActiveGameSessionAbandonment();
    expect(resume.remoteGuestResumeAtPageLoad()).toBeNull();
    resume.endActiveGameSessionAbandonment();
    expect(resume.remoteGuestResumeAtPageLoad()).toEqual(marker);
    resume.armActiveGameSession({ ...marker, gameId: "replacement" });
    expect(resume.remoteGuestResumeAtPageLoad()).toBeNull();
  });

  it.each([{ isHost: true }, { ownsForgeHost: true }, { relayHost: "127.0.0.1" }])(
    "leaves owned engine/relay recovery to its existing path (%j)",
    async (overrides) => {
      const resume = await boot({ ...marker, ...overrides });
      expect(resume.remoteGuestResumeAtPageLoad()).toBeNull();
    },
  );

  it("does not claim a new game armed after startup", async () => {
    const resume = await boot(null);
    resume.armActiveGameSession(marker);
    expect(resume.remoteGuestResumeAtPageLoad()).toBeNull();
  });
});
