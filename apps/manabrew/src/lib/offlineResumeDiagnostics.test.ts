/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from "vitest";
import {
  beginOfflineResumeDiagnostics,
  classifyOfflineStartupFailure,
  noteOfflineSelectedRelease,
  noteOfflineWorkerAsset,
  noteOfflineResumeEvent,
  offlineResumeDiagnosticReport,
} from "./offlineResumeDiagnostics";

describe("offline iPad lifecycle log", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("records when a new document replaces an in-progress game", () => {
    noteOfflineResumeEvent("offline_game_started", true);
    const stop = beginOfflineResumeDiagnostics();
    try {
      const data = JSON.parse(offlineResumeDiagnosticReport());
      expect(data.activeOfflineGame).toBe(false);
      expect(data.events.map((e: { event: string }) => e.event)).toEqual([
        "offline_game_started",
        "document_restarted_with_active_game",
      ]);
    } finally {
      stop();
    }
  });

  it("does not confuse another tab's active game with a document restart", () => {
    window.localStorage.setItem(
      "manabrew.offlineResumeDiagnostics.v1",
      JSON.stringify({ version: 1, activeOfflineGame: true, events: [] }),
    );
    const stop = beginOfflineResumeDiagnostics();
    try {
      const data = JSON.parse(offlineResumeDiagnosticReport());
      expect(data.activeOfflineGame).toBe(false);
      expect(data.events.at(-1).event).toBe("document_start");
    } finally {
      stop();
    }
  });

  it("keeps this tab's active game after another tab overwrites the shared log", () => {
    noteOfflineResumeEvent("offline_game_started", true);
    window.localStorage.setItem(
      "manabrew.offlineResumeDiagnostics.v1",
      JSON.stringify({ version: 1, activeOfflineGame: false, events: [] }),
    );
    expect(JSON.parse(offlineResumeDiagnosticReport()).activeOfflineGame).toBe(true);
    const stop = beginOfflineResumeDiagnostics();
    try {
      const data = JSON.parse(offlineResumeDiagnosticReport());
      expect(data.activeOfflineGame).toBe(false);
      expect(data.events.at(-1).event).toBe("document_restarted_with_active_game");
    } finally {
      stop();
    }
  });

  it("separates BFCache from navigation and redacts untrusted errors", () => {
    const stop = beginOfflineResumeDiagnostics();
    try {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      noteOfflineResumeEvent("engine_worker_error", undefined, "private user name");
      const data = JSON.parse(offlineResumeDiagnosticReport());
      expect(data.events.find((e: { event: string }) => e.event === "pagehide").reason).toBe(
        "bfcache",
      );
      expect(JSON.stringify(data)).not.toContain("private user name");
    } finally {
      stop();
    }
  });

  it("records validated identity and classifies start failures without leaking errors", () => {
    noteOfflineResumeEvent("offline_start_requested");
    noteOfflineSelectedRelease("1".repeat(20));
    noteOfflineSelectedRelease("private-release");
    noteOfflineResumeEvent("offline_game_started", true);
    noteOfflineWorkerAsset("/assets/forge-engine.worker-aBcDeF123.js?secret=private-token");
    noteOfflineResumeEvent(
      "offline_start_failed",
      undefined,
      classifyOfflineStartupFailure(new Error("Game ended before startup completed.")),
    );
    noteOfflineResumeEvent("offline_game_ended", false);
    const report = JSON.parse(offlineResumeDiagnosticReport());
    expect(report.identity.selectedRelease).toBe("1".repeat(20));
    expect(report.identity.forgeWorkerAsset).toBe("forge-engine.worker-aBcDeF123.js");
    expect(
      report.events.find((e: { event: string }) => e.event === "offline_start_failed").reason,
    ).toBe("startup_abort");
    expect(JSON.stringify(report)).not.toContain("private");
    expect(classifyOfflineStartupFailure(new Error("private deck name"))).toBe("unknown");
    expect(classifyOfflineStartupFailure(new Error("Game worker terminated."))).toBe(
      "worker_terminated",
    );
    noteOfflineResumeEvent("offline_start_requested");
    expect(JSON.parse(offlineResumeDiagnosticReport()).identity.forgeWorkerAsset).toBeUndefined();
  });

  it("classifies a preserved checkpoint as an ownership conflict, not an engine failure", () => {
    expect(classifyOfflineStartupFailure(new Error(
      "A saved Forge game is still present. Resume it or use the offline setup to save the checkpoint and start a new game.",
    ))).toBe("ownership_conflict");
  });

  it("classifies WASM compilation failures without storing their message", () => {
    const message =
      "WebAssembly.Module doesn't parse at byte 543496: structural type is not a subtype of the specified supertype";
    const compileError = new Error("private diagnostic detail");
    compileError.name = "CompileError";
    expect(classifyOfflineStartupFailure(compileError)).toBe("wasm_compile_error");
    expect(classifyOfflineStartupFailure(new Error(message))).toBe("wasm_compile_error");
    expect(classifyOfflineStartupFailure(new Error("private CompileError detail"))).toBe("unknown");
    noteOfflineResumeEvent(
      "offline_start_failed",
      undefined,
      classifyOfflineStartupFailure(compileError),
    );
    const report = JSON.parse(offlineResumeDiagnosticReport());
    expect(report.events.at(-1).reason).toBe("wasm_compile_error");
    expect(JSON.stringify(report)).not.toContain("private diagnostic detail");
    expect(JSON.stringify(report)).not.toContain("543496");
  });

  it("records the selected prewarmed worker after an offline launch", () => {
    noteOfflineResumeEvent("offline_start_requested");
    noteOfflineResumeEvent("offline_game_started", true);
    noteOfflineWorkerAsset(
      "/assets/forge-engine.worker-aBcDeF123.js?debug=sample-marker",
      "offline_worker_selected",
    );
    noteOfflineResumeEvent("offline_start_acknowledged");
    const report = JSON.parse(offlineResumeDiagnosticReport());
    expect(
      report.events.find((e: { event: string }) => e.event === "offline_worker_selected")
        ?.forgeWorkerAsset,
    ).toBe("forge-engine.worker-aBcDeF123.js");
    expect(report.events.at(-1).forgeWorkerAsset).toBe("forge-engine.worker-aBcDeF123.js");
    expect(JSON.stringify(report)).not.toContain("sample-marker");
  });

  it("retains at most the latest 32 lifecycle events", () => {
    for (let i = 0; i < 40; i++) noteOfflineResumeEvent("app_visible");
    expect(JSON.parse(offlineResumeDiagnosticReport()).events).toHaveLength(32);
  });
});
