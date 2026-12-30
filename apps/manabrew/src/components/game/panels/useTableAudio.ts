import { useEffect, useRef, useState } from "react";
import { getPlatform } from "@/platform";
import { useChatStore } from "@/stores/useChatStore";
import { useGameStore } from "@/stores/useGameStore";
import { useServerStore } from "@/stores/useServerStore";
import type { ChatMessagePayload } from "@/types/server";
import { localTableVoice, unlockTableVoice } from "./tableVoice";

export type TableAudio = ReturnType<typeof useTableAudio>;

/** Outlives the chat panel. Hiding the page or losing the connection only pauses it. */
export function useTableAudio() {
  const room = useServerStore((s) => s.currentRoom?.room_id);
  const game = useServerStore((s) => s.gameId);
  const name = useServerStore((s) => s.username);
  const over = useGameStore((s) => s.gameView?.gameOver);
  const session = JSON.stringify([room, game, name]);
  const [enabledFor, setEnabledFor] = useState("");
  const [status, setStatus] = useState("");
  const [target, setTarget] = useState("");
  const voice = useRef<ReturnType<typeof localTableVoice> | null>(null);
  const enabled = enabledFor === session && !over;

  useEffect(() => {
    if (!enabled) return;
    const playing = () => {
      const s = useServerStore.getState();
      return (
        s.username === name &&
        s.gameId === game &&
        s.currentRoom?.room_id === room &&
        s.currentRoom?.status === "InGame" &&
        s.currentRoom.players.some((p) => p.username === name)
      );
    };
    const current = () => {
      const s = useServerStore.getState();
      return (
        playing() &&
        document.visibilityState === "visible" &&
        s.connected &&
        !!s.currentRoom?.players.some((p) => p.username === name && p.connected)
      );
    };
    const channel = localTableVoice(
      current,
      (text) => {
        void useChatStore
          .getState()
          .send("Room", text)
          .catch(() => setStatus("Could not send message"));
      },
      setStatus,
    );
    voice.current = channel;
    const check = () => {
      if (!playing()) setEnabledFor("");
      else if (!current()) channel.pause();
    };
    const off = getPlatform().events.on<ChatMessagePayload>("server:chat_message", (msg) => {
      if (
        msg.scope === "Room" &&
        msg.room_id === room &&
        msg.from !== name &&
        useServerStore.getState().currentRoom?.players.some((p) => p.username === msg.from)
      )
        channel.say(msg.from, msg.text);
    });
    const unsubscribe = useServerStore.subscribe(check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pagehide", channel.pause);
    check();
    return () => {
      off();
      unsubscribe();
      channel.close();
      voice.current = null;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pagehide", channel.pause);
    };
  }, [enabled, game, name, room]);

  return {
    enabled,
    status,
    target,
    setTarget,
    toggle() {
      if (!enabled) unlockTableVoice();
      setStatus("");
      setEnabledFor(enabled ? "" : session);
    },
    listen: () => voice.current?.listen(target),
    stopListening: () => voice.current?.stopListening(),
  };
}
