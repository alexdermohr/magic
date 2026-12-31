/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAvailableOfflineRelease, readSelectedOfflineRelease, useAutomaticOfflineUpdate, useOfflineReleaseStatus } from "./useOfflineReleaseStatus";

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
    const unknown = {available:null,siteLoginExpired:false};
    expect(await readAvailableOfflineRelease(signal)).toEqual({available:newRelease,siteLoginExpired:false});
    expect(fetchMock).toHaveBeenCalledWith("/offline-version.json?__offline_fetch=1", {cache:"no-store",signal});
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({version:"private data"})));
    expect(await readAvailableOfflineRelease(signal)).toEqual(unknown);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await readAvailableOfflineRelease(signal)).toEqual(unknown);
  });
  it("only calls the site login expired for the gate's own 401", async () => {
    const signal = new AbortController().signal;
    const gate = {"X-Manabrew-Site-Access":"required"};
    for (const [status, headers, siteLoginExpired] of [[401,{},false],[503,gate,false],[401,gate,true]] as const) {
      fetchMock.mockResolvedValueOnce(new Response(null, {status,headers}));
      expect(await readAvailableOfflineRelease(signal)).toEqual({available:null,siteLoginExpired});
    }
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
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:newRelease,siteLoginExpired:false});
      const next = "3".repeat(20);
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({version:next})));
      const previousUrl = location.href;
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:next,siteLoginExpired:false});
      fetchMock.mockResolvedValueOnce(new Response(null, {status:401,headers:{"X-Manabrew-Site-Access":"required"}}));
      await act(async () => document.dispatchEvent(new Event("visibilitychange")));
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:null,siteLoginExpired:true});
      fetchMock.mockRejectedValueOnce(new TypeError("offline"));
      await act(async () => window.dispatchEvent(new Event("online")));
      expect(JSON.parse(element.textContent!)).toEqual({installed:oldRelease,available:null,siteLoginExpired:false});
      expect(location.href).toBe(previousUrl);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      await act(async () => root.unmount());
      element.remove();
    }
  });
  it("asks again in an open lobby after a short server error, without any browser event", async () => {
    vi.useFakeTimers();
    const element = document.createElement("div");
    const root = createRoot(element);
    function Test({ repeat }: { repeat: boolean }) {
      return createElement("span", null, useOfflineReleaseStatus("lobby", repeat).available);
    }
    const settle = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    try {
      fetchMock.mockResolvedValueOnce(new Response(null, {status:503}));
      await act(async () => root.render(createElement(Test, {repeat:true})));
      await settle(0);
      expect(element.textContent).toBe("");
      await settle(30_000);
      expect(element.textContent).toBe(newRelease);
      fetchMock.mockResolvedValueOnce(new Response(null, {status:503}));
      await settle(10 * 60_000);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(element.textContent).toBe(newRelease);
      fetchMock.mockClear();
      await act(async () => root.render(createElement(Test, {repeat:false})));
      await settle(60 * 60_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
      vi.useRealTimers();
    }
  });
  it("opens the installer only in a quiet lobby, and not again right after an attempt", async () => {
    vi.useFakeTimers();
    sessionStorage.clear();
    const assign = vi.fn();
    vi.stubGlobal("location", {search:"",assign});
    const root = createRoot(document.createElement("div"));
    let idle = false;
    function Test({ version }: { version: string | null }) {
      useAutomaticOfflineUpdate(version, () => idle);
      return null;
    }
    const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    try {
      await act(async () => root.render(createElement(Test, {version:null})));
      idle = true;
      await pass(60_000);
      expect(assign).not.toHaveBeenCalled();
      idle = false;
      await act(async () => root.render(createElement(Test, {version:newRelease})));
      await pass(60_000);
      expect(assign).not.toHaveBeenCalled();
      idle = true;
      await pass(10_000);
      window.dispatchEvent(new Event("pointerdown"));
      await pass(14_000);
      expect(assign).not.toHaveBeenCalled();
      await pass(1_000);
      expect(assign.mock.calls).toEqual([["/offline-setup.html?update=1&entry=play"]]);
      await pass(29 * 60_000);
      expect(assign).toHaveBeenCalledTimes(1);
      await pass(2 * 60_000);
      expect(assign).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => root.unmount());
      vi.useRealTimers();
    }
  });
});
