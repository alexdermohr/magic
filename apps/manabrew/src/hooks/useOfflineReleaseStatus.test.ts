/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAvailableOfflineRelease, readSelectedOfflineRelease, useOfflineReleaseStatus } from "./useOfflineReleaseStatus";

const oldRelease = "1".repeat(20);
const newRelease = "2".repeat(20);
const prefix = "manabrew-ipad-offline-";
const selectedCache = "manabrew-ipad-selected-release-v1";

describe("offline release status", () => {
  let worker: EventTarget & { controller?: object };
  let fetchMock: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    worker = Object.assign(new EventTarget(), {controller: {}});
    Object.defineProperty(navigator, "serviceWorker", {configurable:true, value:worker});
    Object.defineProperty(document, "hidden", {configurable:true, value:false});
    open = vi.fn(async (name: string) => ({
      match: async (path: string) => {
        if (name === selectedCache && path === "/selected-release") return new Response(oldRelease);
        if (path === "/offline-ready.json" && name === prefix + oldRelease) return new Response(oldRelease);
        if (path === "/offline-ready.json" && name === prefix + newRelease) return new Response(newRelease);
        return undefined;
      },
    }));
    vi.stubGlobal("caches", {keys: async () => [selectedCache, prefix+oldRelease,prefix+newRelease],open});
    fetchMock = vi.fn(async () => new Response(JSON.stringify({version:newRelease})));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "serviceWorker");
    Reflect.deleteProperty(document, "hidden");
    vi.unstubAllGlobals();
  });
  it("uses the READY selected release rather than the newest cached name", async () => {
    expect(await readSelectedOfflineRelease()).toBe(oldRelease);
    expect(open.mock.calls.map(args=>args[0])).toEqual([selectedCache,prefix+oldRelease]);
  });
  it("does not claim a release in an uncontrolled regular browser", async () => {
    worker.controller = undefined;
    expect(await readSelectedOfflineRelease()).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
  it("only accepts a valid network release ID and fails open offline", async () => {
    const signal = new AbortController().signal;
    expect(await readAvailableOfflineRelease(signal)).toBe(newRelease);
    expect(fetchMock).toHaveBeenCalledWith("/offline-version.json?__offline_fetch=1", {cache:"no-store",signal});
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({version:"private data"})));
    expect(await readAvailableOfflineRelease(signal)).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await readAvailableOfflineRelease(signal)).toBeNull();
  });
  it("rechecks on foreground without changing caches or navigating", async () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const root = createRoot(element);
    function Test() {
      const status = useOfflineReleaseStatus("play");
      return createElement("span", null, JSON.stringify(status));
    }
    try {
      await act(async () => root.render(createElement(Test)));
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:newRelease});
      const next = "3".repeat(20);
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({version:next})));
      const previousUrl = location.href;
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:next});
      expect(location.href).toBe(previousUrl);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => root.unmount());
      element.remove();
    }
  });
});
