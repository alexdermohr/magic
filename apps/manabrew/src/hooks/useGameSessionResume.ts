import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getPlatform } from "@/platform";
import { buildEngineGameRouteState } from "@/game/engineGameLaunch";
import { stopLocalHostedAiRelay, teardownForgeAiSession } from "@/game/hostedAiPlay";
import {
  activeGameSessionAtPageLoad,
  clearActiveGameSession,
  isActiveGameSessionAbandonmentPending,
  isActiveGameSessionAtPageLoadCurrent,
} from "@/lib/activeGameSession";
import { peekSpawnedBots } from "@/lib/spawnedBots";
import { isPromptLoggingEnabled } from "@/lib/debugPrompts";
import { useGameStore } from "@/stores/useGameStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useServerStore } from "@/stores/useServerStore";
import { useMultiplayerLimitedStore } from "@/stores/useMultiplayerLimitedStore";
const NO_GAME_FOUND_AFTER_MS = 5000;
const rlog = (...args: unknown[]) => {
  if (isPromptLoggingEnabled()) console.log("[resume]", ...args);
};
export function useGameSessionResume() {
  const navigate = useNavigate();
  const connected = useServerStore((s) => s.connected);
  const currentRoom = useServerStore((s) => s.currentRoom);
  const username = useServerStore((s) => s.username);
  const gameStarted = useServerStore((s) => s.gameStarted);
  const gameRoomId = useServerStore((s) => s.gameRoomId);
  const session = activeGameSessionAtPageLoad();
  const limitedMatchReturn = useMultiplayerLimitedStore((state) => state.matchReturn);
  const limitedRoomEngine = useMultiplayerLimitedStore((state) => state.originalRoom?.engine);
  const hasLimitedReturn = session != null && limitedMatchReturn?.roomId === session.roomId;
  const recoveringLegacyLimited = hasLimitedReturn && limitedRoomEngine === "Manabrew";
  const recoveringLimitedMatch = recoveringLegacyLimited || (hasLimitedReturn && session.isHost);
  const settled = useRef(false);
  const resyncRequested = useRef(false);
  const respawnedBots = useRef(new Map<string, { pending: boolean; retryAt: number }>());
  const cancellationHandled = useRef(false);
  // A guest's engine lives outside this document. Losing a local marker,
  // failing to construct the board, or timing out on a room list is not
  // authorization to abandon the seat on the relay.
  const remoteGuest =
    session != null && !session.isHost && !session.ownsForgeHost && !session.relayHost;
  // AppShell owns this subscription even before the game view mounts.
  // Read live state synchronously: a late relay error must not terminate
  // a local game, while an active multiplayer game still loses its room.
  useEffect(() => {
    const events = getPlatform().events;
    return events.on<{ reason: string; message: string }>("server:room_lost", (payload) => {
      const { isGameActive, isMultiplayer } = useGameStore.getState();
      if (isGameActive && isMultiplayer) events.emit("game:forced_end", payload);
    });
  }, []);
  useEffect(() => {
    rlog("mount: session marker =", session);
  }, [session]);
  useEffect(() => {
    if (!session || recoveringLimitedMatch || !isActiveGameSessionAtPageLoadCurrent()) return;
    let cancelled = false;
    void (async () => {
      if (getPlatform().type === "tauri" && (session.ownsForgeHost || session.relayHost)) {
        const [forgeRoomRunning, localRelayRunning] = await Promise.all([
          getPlatform()
            .invoke<boolean>("forge_room_running")
            .catch(() => false),
          session.relayHost
            ? getPlatform()
                .invoke<boolean>("local_relay_running")
                .catch(() => false)
            : Promise.resolve(true),
        ]);
        if (cancelled) return;
        if (!forgeRoomRunning || !localRelayRunning) {
          settled.current = true;
          clearActiveGameSession();
          useServerStore.setState({ hostingForgeRoom: false });
          await useServerStore.getState().leaveRoom();
          if (localRelayRunning && session.relayHost) await stopLocalHostedAiRelay();
          toast.info(`Your previous desktop Forge game ended when the app closed.`);
          navigate("/lobby", { replace: true });
          return;
        }
      }
      if (cancelled) return;
      const server = useServerStore.getState();
      if (session.ownsForgeHost) {
        useServerStore.setState({ hostingForgeRoom: true });
      }
      if (server.error || server.reconnect?.phase === "reconnecting") return;
      if (server.connected || server.connecting) {
        rlog("connect skipped — already", server.connected ? "connected" : "connecting");
        return;
      }
      const prefs = usePreferencesStore.getState();
      if (!session.username && !prefs.serverUsername) {
        rlog("connect aborted — no persisted serverUsername; clearing marker");
        clearActiveGameSession();
        return;
      }
      const relayHost = session.relayHost ?? prefs.serverHost;
      const relayPort = session.relayPort ?? prefs.serverPort;
      const relayUsername = session.username || prefs.serverUsername;
      rlog(
        `connecting as '${relayUsername}' to ${relayHost}:${relayPort}` +
          ` (marker.username='${session.username}', roomId='${session.roomId}', isHost=${session.isHost})`,
      );
      void server.connect(
        relayHost,
        relayPort,
        relayUsername,
        session.relayPassword ?? prefs.serverPassword,
        undefined,
        true,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [session, navigate, recoveringLimitedMatch]);
  useEffect(() => {
    if (!session) return;
    rlog(
      `state: connected=${connected} username='${username}' gameActive=${useGameStore.getState().isGameActive}` +
        ` room=${currentRoom ? `{id:'${currentRoom.room_id}', status:'${currentRoom.status}', host:'${currentRoom.host}', players:[${currentRoom.players.map((p) => `${p.username}${p.is_bot ? "(bot)" : ""}:${p.connected ? "on" : "off"}`).join(", ")}]}` : "null"}`,
    );
  }, [session, connected, currentRoom, username]);
  useEffect(() => {
    if (!session || isActiveGameSessionAtPageLoadCurrent()) return;
    if (!cancellationHandled.current && !settled.current) {
      cancellationHandled.current = true;
      settled.current = true;
      // Explicit abandonment owns its own LeaveRoom. A marker can also be
      // replaced by another tab or cleared by a failed local launch.
      if (!remoteGuest && currentRoom?.room_id === session.roomId) {
        void useServerStore.getState().leaveRoom();
      }
    }
    if (gameStarted && useServerStore.getState().gameId === session.gameId) {
      useServerStore.setState({ gameStarted: false });
    }
  }, [session, connected, currentRoom, gameStarted, remoteGuest]);
  useEffect(() => {
    if (!session || recoveringLimitedMatch || settled.current || !connected || !currentRoom) return;
    if (isActiveGameSessionAbandonmentPending()) return;
    if (!isActiveGameSessionAtPageLoadCurrent()) return;
    if (useGameStore.getState().isGameActive) return;
    if (currentRoom.room_id !== session.roomId) return;
    if (currentRoom.status !== "InGame") {
      rlog(`resync-effect: room status is '${currentRoom.status}', waiting for InGame`);
      return;
    }
    const me = username ?? session.username;
    if (!session.spectator && !currentRoom.players.some((p) => p.username === me)) {
      rlog(
        `resync-effect: '${me}' NOT among room players [${currentRoom.players.map((p) => p.username).join(", ")}] — membership check failed`,
      );
      return;
    }
    // A replicated engine (Ironsmith) outlives its host: the relay has handed
    // the room to another seat, so this seat rejoins it like any guest.
    if (session.isHost && currentRoom.host === me) {
      rlog("resync-effect: session.isHost=true → force-ending game and kicking to lobby");
      settled.current = true;
      clearActiveGameSession();
      useServerStore.setState({ gameId: session.gameId });
      void useServerStore.getState().endGame();
      toast.error(`Your game could not be resumed \u2014 the host left mid-game.`);
      navigate("/lobby", { replace: true });
      return;
    }
    if (resyncRequested.current) return;
    rlog(`resync-effect: reseated as '${me}', requesting resync`);
    resyncRequested.current = true;
    void getPlatform().server?.requestResync();
  }, [session, connected, currentRoom, username, navigate, recoveringLimitedMatch]);
  useEffect(() => {
    if (!connected) {
      respawnedBots.current.clear();
      resyncRequested.current = false;
      return;
    }
    if (!session || recoveringLegacyLimited) return;
    if (!currentRoom || currentRoom.status !== "InGame") return;
    if (currentRoom.room_id !== session.roomId) return;
    if (session.isHost && currentRoom.host === (username ?? session.username)) return;
    const server = getPlatform().server;
    if (!server) return;
    const respawn = () => {
      if (isActiveGameSessionAbandonmentPending() || !isActiveGameSessionAtPageLoadCurrent())
        return;
      const live = useServerStore.getState();
      const room = live.currentRoom;
      if (!live.connected || room?.room_id !== session.roomId || room.status !== "InGame") return;
      const me = live.username ?? session.username;
      if (session.isHost && room.host === me) return;
      if (!room.players.some((player) => player.username === me && player.connected)) return;
      for (const bot of peekSpawnedBots(room.room_id)) {
        if (!room.players.some((p) => p.is_bot && p.username === bot.username && !p.connected))
          continue;
        const previous = respawnedBots.current.get(bot.username);
        if (previous?.pending || (previous && previous.retryAt > Date.now())) continue;
        const attempt = { pending: true, retryAt: 0 };
        respawnedBots.current.set(bot.username, attempt);
        rlog(`bot-respawn-effect: spawning '${bot.username}'`);
        void server
          .spawnAiBot(bot)
          .then(() => {
            // A successfully started bot owns its socket reconnect loop.
            attempt.pending = false;
            attempt.retryAt = Infinity;
          })
          .catch((error) => {
            attempt.pending = false;
            attempt.retryAt = Date.now() + 2000;
            console.warn(`[resume] failed to respawn bot '${bot.username}':`, error);
          });
      }
    };
    respawn();
    // A transient spawn rejection may produce no room update to re-run the effect.
    const timer = setInterval(respawn, 2000);
    return () => clearInterval(timer);
  }, [session, connected, currentRoom, username, recoveringLegacyLimited]);
  useEffect(() => {
    if (!session || recoveringLegacyLimited || settled.current || !gameStarted) return;
    if (isActiveGameSessionAbandonmentPending()) return;
    if (!isActiveGameSessionAtPageLoadCurrent()) return;
    if (gameRoomId !== session.roomId) return;
    if (currentRoom?.room_id !== session.roomId) return;
    if (useGameStore.getState().isGameActive) {
      rlog("gameStarted-effect: game already active, clearing gameStarted flag");
      useServerStore.setState({ gameStarted: false });
      return;
    }
    const server = useServerStore.getState();
    if (session.isHost && currentRoom.host === (server.username ?? session.username)) return;
    const launch = buildEngineGameRouteState(
      server.username,
      server.currentRoom,
      server.playerOrder,
      server.playerDecks,
      server.startingLife,
    );
    useServerStore.setState({ gameStarted: false });
    if (launch.error) {
      rlog(`gameStarted-effect: launch build failed — ${launch.error}; kicking to lobby`);
      if (remoteGuest) {
        // A partial/stale resync must not discard the remote match. Keep the
        // marker so the user can retry in the lobby after the next update.
        resyncRequested.current = false;
      } else {
        settled.current = true;
        clearActiveGameSession();
        void teardownForgeAiSession(session);
      }
      toast.error(launch.error);
      navigate("/lobby", { replace: true });
      return;
    }
    settled.current = true;
    rlog("gameStarted-effect: navigating to /play");
    navigate("/play", { state: launch.state });
  }, [
    session,
    gameStarted,
    gameRoomId,
    currentRoom,
    navigate,
    recoveringLegacyLimited,
    remoteGuest,
  ]);
  useEffect(() => {
    if (!session || recoveringLimitedMatch || settled.current || !connected) return;
    if (isActiveGameSessionAbandonmentPending()) return;
    if (!isActiveGameSessionAtPageLoadCurrent()) return;
    rlog(`fallback-timer: armed, will check in ${NO_GAME_FOUND_AFTER_MS}ms`);
    const timer = setTimeout(() => {
      if (isActiveGameSessionAbandonmentPending()) return;
      if (settled.current || !isActiveGameSessionAtPageLoadCurrent()) return;
      if (useGameStore.getState().isGameActive) {
        rlog("fallback-timer: fired but game is active — no kick");
        return;
      }
      const server = useServerStore.getState();
      const me = server.username ?? session.username;
      const inGame =
        server.currentRoom?.room_id === session.roomId &&
        server.currentRoom.status === "InGame" &&
        server.currentRoom.players.some((p) => p.username === me);
      if (inGame) {
        rlog("fallback-timer: matching InGame room retained — no leave");
        // The first resync may have arrived before all launch data, or
        // been lost during the socket transition. Retry the same seat.
        if (remoteGuest) void getPlatform().server?.requestResync();
        return;
      }
      rlog(
        `fallback-timer: gameActive=false, matchingInGame=false` +
          ` (me='${me}', room=${server.currentRoom ? `{status:'${server.currentRoom.status}', players:[${server.currentRoom.players.map((p) => p.username).join(", ")}]}` : "null"})`,
      );
      if (remoteGuest) {
        // Auth success can precede player/room lists or a reconstructed
        // room by more than five seconds. Absence is not a terminal event.
        void server.listRooms().catch(() => undefined);
        void server.listPlayers().catch(() => undefined);
        toast.info(`Your previous game is not available yet. You can retry from the lobby.`);
        navigate("/lobby", { replace: true });
        return;
      }
      settled.current = true;
      clearActiveGameSession();
      void teardownForgeAiSession(session);
      toast.info(`Your previous game has ended.`);
      navigate("/lobby", { replace: true });
    }, NO_GAME_FOUND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [session, connected, navigate, recoveringLimitedMatch, remoteGuest]);
}
