import { useEffect, useRef, useState } from "react";
import { getPlatform } from "@/platform";
import { useGameStore } from "@/stores/useGameStore";
import type { ChatMessagePayload } from "@/types/server";
import { localTableVoice, unlockTableVoice } from "./tableVoice";
import { MessageSquare } from "lucide-react";
import { AppSelect, AppSelectOption } from "@/components/ui/AppSelect";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "@/components/lobby/ChatPanel";
import { useChatStore } from "@/stores/useChatStore";
import { useServerStore } from "@/stores/useServerStore";

export function GameChatButton({
  active = false,
  onClick,
}: {
  active?: boolean;
  onClick: () => void;
}) {
  const unread = useChatStore((s) => s.unread.Room + s.unread.Lobby);

  return (
    <Button
      variant={active ? "selected" : "outline"}
      size="icon"
      className="relative h-10 w-10 shrink-0 touch:min-h-11 touch:min-w-11 rounded-full shadow-lg backdrop-blur-sm"
      aria-label={unread > 0 ? `Open chat, ${unread} unread messages` : "Open chat"}
      aria-pressed={active}
      title="Open chat"
      onClick={onClick}
    >
      <MessageSquare className="h-4 w-4" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 min-w-5 rounded-full bg-primary px-1.5 text-ui-meta text-primary-foreground"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Button>
  );
}

function TableAudio({ room, game, name }: { room: string; game: string; name: string }) {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState("");
  const [target, setTarget] = useState("");
  const voice = useRef<ReturnType<typeof localTableVoice> | null>(null);
  const players = useServerStore((s) => s.currentRoom?.players);
  useEffect(() => {
    if (!enabled) return;
    const current = () => {
      const s = useServerStore.getState();
      return (
        document.visibilityState === "visible" &&
        s.connected &&
        s.username === name &&
        s.gameId === game &&
        s.currentRoom?.room_id === room &&
        s.currentRoom.status === "InGame" &&
        s.currentRoom.players.some((p) => p.username === name && p.connected) &&
        !useGameStore.getState().gameView?.gameOver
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
    const stop = () => {
      channel.close();
      setEnabled(false);
    };
    const check = () => {
      if (!current()) stop();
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
    const disconnect = useServerStore.subscribe(check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pagehide", stop);
    check();
    return () => {
      off();
      disconnect();
      channel.close();
      voice.current = null;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pagehide", stop);
    };
  }, [enabled, game, name, room]);
  return (
    <div className="flex flex-wrap items-center gap-1 text-ui-meta">
      <Button
        size="sm"
        variant="outline"
        aria-pressed={enabled}
        onClick={() => {
          if (enabled) voice.current?.close();
          else unlockTableVoice();
          setStatus("");
          setEnabled(!enabled);
        }}
      >
        {enabled ? "Turn off table voices" : "Enable table voices"}
      </Button>
      {enabled && (
        <>
          <AppSelect aria-label="Address a player" value={target} onValueChange={setTarget}>
            <AppSelectOption value="">Everyone</AppSelectOption>
            {players
              ?.filter((p) => p.username !== name && !p.is_bot)
              .map((p) => (
                <AppSelectOption key={p.username} value={p.username}>
                  {p.username}
                </AppSelectOption>
              ))}
          </AppSelect>
          <Button size="sm" variant="outline" onClick={() => voice.current?.listen(target)}>
            Speak
          </Button>
          <p>Speak one sentence in German. Everyone at the table will see the transcript.</p>
          <span role="status">{status}</span>
        </>
      )}
    </div>
  );
}

export function GameChat() {
  const game = useServerStore((s) => s.gameId);
  const over = useGameStore((s) => s.gameView?.gameOver);
  const currentRoom = useServerStore((s) => s.currentRoom);
  const username = useServerStore((s) => s.username);
  const connected = useServerStore((s) => s.connected);

  if (!currentRoom) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <p className="text-ui-meta text-muted-foreground">
        Chat is monitored. Keep it respectful—the banhammer is ready.
      </p>
      {game &&
        connected &&
        username &&
        !over &&
        currentRoom.status === "InGame" &&
        currentRoom.players.some((p) => p.username === username && p.connected) && (
          <TableAudio
            key={JSON.stringify([currentRoom.room_id, game, username])}
            room={currentRoom.room_id}
            game={game}
            name={username}
          />
        )}
      <ChatPanel
        key={currentRoom.room_id}
        currentRoom={currentRoom}
        currentUsername={username}
        disabled={!connected}
        className="min-h-0 flex-1"
      />
    </div>
  );
}
