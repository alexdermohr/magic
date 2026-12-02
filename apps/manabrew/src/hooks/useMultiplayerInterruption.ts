import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getPlatform } from "@/platform";
import { useGameStore } from "@/stores/useGameStore";
import { useServerStore } from "@/stores/useServerStore";
import { DEFAULT_RECONNECT_TIMEOUT_S } from "@/types/server";
import { resumeReconnectDeadline, selfReconnectWindowS } from "@/lib/reconnectDeadline";
import { peekActiveGameSession } from "@/lib/activeGameSession";
export interface MultiplayerInterruption {
  waiting: boolean;
  reason: "self" | "opponent";
  secondsLeft: number | null;
  disconnectedNames: string[];
}
export function useMultiplayerInterruption(): MultiplayerInterruption {
  const isMultiplayer = useGameStore((s) => s.isMultiplayer);
  const isGameActive = useGameStore((s) => s.isGameActive);
  const isEngineHost = useGameStore((s) => s.isHost);
  const gameOver = useGameStore((s) => s.gameView?.gameOver ?? false);
  const gameOverPrompt = useGameStore((s) => s.currentPrompt?.input.type === "gameOver");
  const reconnectPhase = useServerStore((s) => s.reconnect.phase);
  const currentRoom = useServerStore((s) => s.currentRoom);
  const username = useServerStore((s) => s.username);
  const gamePlayers = useGameStore((s) => s.gameView?.players);
  // An eliminated player is a spectator: the game never needs them again, so
  // their absence is not an interruption. The room host is the exception —
  // when the host plays, their connection carries the engine, so their
  // disconnect matters even after elimination.
  const stillNeeded = (p: { username: string }) =>
    p.username === currentRoom?.host ||
    (gamePlayers?.find((gp) => gp.name === p.username)?.status ?? "playing") === "playing";
  const disconnectedNames = (currentRoom?.status === "InGame" ? currentRoom.players : [])
    .filter((p) => !p.is_bot && !p.connected && p.username !== username && stillNeeded(p))
    .map((p) => p.username);
  const roomSeats = currentRoom?.status === "InGame" ? currentRoom.players : null;
  const concededSlots = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!isGameActive) {
      concededSlots.current.clear();
      return;
    }
    if (!isEngineHost || !isMultiplayer || gameOver || !roomSeats || !gamePlayers) return;
    const seated = new Set(roomSeats.map((p) => p.username));
    const platform = getPlatform();
    for (const gp of gamePlayers) {
      if (gp.status !== "playing" || seated.has(gp.name) || concededSlots.current.has(gp.id)) {
        continue;
      }
      concededSlots.current.add(gp.id);
      void platform.game.sendDirective({ playerSlot: gp.id, directive: { type: "concede" } });
      toast.info(`${gp.name}'s seat was forfeited — conceded.`);
    }
  }, [isEngineHost, isMultiplayer, isGameActive, gameOver, roomSeats, gamePlayers]);
  const selfDisconnected = reconnectPhase === "reconnecting";
  const waiting =
    isMultiplayer &&
    isGameActive &&
    !gameOver &&
    !gameOverPrompt &&
    (selfDisconnected || disconnectedNames.length > 0);
  const timeoutS = selfDisconnected
    ? selfReconnectWindowS(
        currentRoom?.reconnect_timeout_s ?? peekActiveGameSession()?.reconnectTimeoutS,
      )
    : (currentRoom?.reconnect_timeout_s ?? DEFAULT_RECONNECT_TIMEOUT_S);
  const deadlineRef = useRef<number | null>(null);
  const expiredRef = useRef(false);
  const deadlinePolicyRef = useRef<{ self: boolean; timeoutS: number } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!waiting) {
      deadlineRef.current = null;
      deadlinePolicyRef.current = null;
      expiredRef.current = false;
      setSecondsLeft(null);
      return;
    }
    const prior = deadlinePolicyRef.current;
    if (deadlineRef.current === null || prior?.self !== selfDisconnected) {
      deadlineRef.current = Date.now() + timeoutS * 1000;
      expiredRef.current = false;
    } else if (prior.timeoutS !== timeoutS) {
      deadlineRef.current += (timeoutS - prior.timeoutS) * 1000;
    }
    deadlinePolicyRef.current = { self: selfDisconnected, timeoutS };
    let hiddenSince: number | null = document.hidden ? Date.now() : null;
    const tick = () => {
      const now = Date.now();
      if (document.hidden) {
        hiddenSince ??= now;
        return;
      }
      if (hiddenSince !== null) {
        deadlineRef.current = resumeReconnectDeadline(deadlineRef.current, hiddenSince, now);
        hiddenSince = null;
      }
      const deadline = deadlineRef.current;
      if (deadline === null) return;
      const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        if (selfDisconnected) {
          // Our own socket never came back — nothing left to wait for.
          toast.error(`Game aborted \u2014 connection could not be restored.`);
          void useGameStore.getState().endGame();
          return;
        }
        const server = useServerStore.getState();
        const room = server.currentRoom;
        const gone = (room?.status === "InGame" ? room.players : []).filter(
          (p) => !p.is_bot && !p.connected && p.username !== server.username,
        );
        if (room && gone.some((p) => p.username === room.host)) {
          // The engine host itself is gone: the game cannot continue.
          toast.error(`Game aborted \u2014 the host did not reconnect in time.`);
          void useGameStore.getState().endGame();
        }
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [waiting, timeoutS, selfDisconnected]);
  return {
    waiting,
    reason: selfDisconnected ? "self" : "opponent",
    secondsLeft,
    disconnectedNames,
  };
}
