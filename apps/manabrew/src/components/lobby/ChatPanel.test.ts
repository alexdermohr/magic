/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useChatStore } from "@/stores/useChatStore";
import { ChatPanel } from "./ChatPanel";

vi.mock("@/platform", () => ({ getPlatform: () => ({ events: { on: () => () => {} } }) }));
vi.mock("@/lib/soundRuntime", () => ({ playSound: vi.fn() }));
vi.mock("@/components/lobby/ChatMessageRow", () => ({
  ChatMessageRow: ({ entry }: { entry: { text: string } }) => entry.text,
}));
vi.mock("@/hooks/useHubAvailable", () => ({ useHubAvailable: () => false }));

it("shows only the current game's lines and keeps older ones folded away", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const line = (id: number, text: string, session?: string) => ({
    id,
    from: "Alex",
    text,
    sentAtMs: id,
    session,
  });
  useChatStore.setState({
    room: [line(1, "Alte Partie", "first"), line(2, "Neue Partie", "second"), line(3, "Ohne")],
  });
  const host = document.createElement("div");
  const root = createRoot(host);
  const show = (chat_session?: string) =>
    act(async () =>
      root.render(
        createElement(ChatPanel, {
          currentRoom: { room_id: "room", players: [], chat_session } as never,
          currentUsername: "Dot",
        }),
      ),
    );
  await show("second");
  const earlier = host.querySelector("details")!;
  expect(earlier.open).toBe(false);
  expect(earlier.textContent).toContain("Alte Partie");
  expect(earlier.textContent).not.toMatch(/Neue Partie|Ohne/);
  expect(host.textContent).toMatch(/Neue Partie.*Ohne/);
  await show(undefined);
  expect(host.querySelector("details")).toBeNull();
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
