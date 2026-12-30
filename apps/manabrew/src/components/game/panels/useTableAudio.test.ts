/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useGameStore } from "@/stores/useGameStore";
import { useServerStore } from "@/stores/useServerStore";
import { useTableAudio, type TableAudio } from "./useTableAudio";

const chat = vi.hoisted(() => ({ handlers: new Set<(msg: object) => void>() }));
vi.mock("@/platform", () => ({
  getPlatform: () => ({
    events: {
      on: (_: string, handler: (msg: object) => void) => {
        chat.handlers.add(handler);
        return () => chat.handlers.delete(handler);
      },
    },
  }),
}));

const room = (id = "room") => ({
  room_id: id,
  status: "InGame",
  players: ["Alex", "Ada"].map((username) => ({ username, connected: true })),
});
const server = (state: object) => act(async () => useServerStore.setState(state as never));
const visible = (state: string) =>
  act(async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
    document.dispatchEvent(new Event("visibilitychange"));
  });

let audio: TableAudio;
let root: Root;
let spoken: { text: string; onend?: () => void }[];
let cancel: ReturnType<typeof vi.fn>;
let abort: ReturnType<typeof vi.fn>;
const line = (text: string) =>
  chat.handlers.forEach((handler) =>
    handler({ scope: "Room", room_id: "room", from: "Ada", text }),
  );
const texts = () => spoken.map((utterance) => utterance.text);

beforeEach(async () => {
  spoken = [];
  cancel = vi.fn();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => [{ lang: "de-DE", localService: true }],
    speak: (utterance: { text: string }) => spoken.push(utterance),
    cancel,
  });
  abort = vi.fn();
  vi.stubGlobal(
    "SpeechRecognition",
    class {
      get processLocally() {
        return true;
      }
      set processLocally(_: boolean) {}
      start() {}
      abort = abort;
    },
  );
  useGameStore.setState({ gameView: null });
  useServerStore.setState({
    connected: true,
    username: "Alex",
    gameId: "game",
    currentRoom: room(),
  } as never);
  root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      createElement(() => {
        audio = useTableAudio();
        return null;
      }),
    ),
  );
  await act(async () => audio.toggle());
});

afterEach(async () => {
  await act(async () => root.unmount());
  Reflect.deleteProperty(document, "visibilityState");
  vi.unstubAllGlobals();
});

it("announces itself inside the tap and then speaks table lines", () => {
  line("Hallo");
  expect(texts()).toEqual(["Tischstimmen an", "Ada sagt: Hallo"]);
});

it("falls silent without a connection and speaks again after the reconnect", async () => {
  line("Eins");
  await server({ connected: false });
  expect(cancel).toHaveBeenCalled();
  line("Verpasst");
  await server({ connected: true });
  line("Zwei");
  expect(audio.enabled).toBe(true);
  expect(texts()).toEqual(["Tischstimmen an", "Ada sagt: Eins", "Ada sagt: Zwei"]);
});

it("falls silent in the background and speaks again on return", async () => {
  await visible("hidden");
  line("Verpasst");
  await visible("visible");
  line("Wieder da");
  expect(audio.enabled).toBe(true);
  expect(texts()).toEqual(["Tischstimmen an", "Ada sagt: Wieder da"]);
});

it("hiding the page ends a recording and says so", async () => {
  await act(async () => audio.listen());
  expect(audio.status).toMatch(/^Microphone on/);
  await visible("hidden");
  await visible("visible");
  expect(abort).toHaveBeenCalledOnce();
  expect(audio.status).toBe("Microphone off");
});

it("closing the panel stops the microphone, not the voices", async () => {
  await act(async () => audio.listen());
  line("Während der Aufnahme");
  expect(texts()).toEqual(["Tischstimmen an"]);
  await act(async () => audio.stopListening());
  expect(abort).toHaveBeenCalledOnce();
  expect(texts()).toEqual(["Tischstimmen an", "Ada sagt: Während der Aufnahme"]);
});

it.each([
  ["the table is left", { currentRoom: null }],
  ["another game starts", { gameId: "next" }],
  ["the game ends", { currentRoom: { ...room(), status: "Lobby" } }],
])("turns off when %s", async (_, change) => {
  await server(change);
  expect(audio.enabled).toBe(false);
  expect(chat.handlers.size).toBe(0);
  line("Zu spät");
  expect(texts()).toEqual(["Tischstimmen an"]);
});

it("ends a running line when the game is over, before the table changes", async () => {
  line("Letzte Worte");
  await act(async () => useGameStore.setState({ gameView: { gameOver: true } } as never));
  expect(cancel).toHaveBeenCalled();
  expect(audio.enabled).toBe(false);
  expect(chat.handlers.size).toBe(0);
});
