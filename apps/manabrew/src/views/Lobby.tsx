import { TablesList } from "@/components/lobby/TablesList";
import { SharedDeckLobby } from "@/components/lobby/SharedDeckLobby";
import { LobbySidePanel } from "@/components/lobby/LobbySidePanel";
import type { ConnectionState } from "@/components/lobby/UserList";
import { TableSetup } from "@/components/lobby/TableSetup";
import { TableCreatingSplash } from "@/components/lobby/TableCreatingSplash";
import { CreateGameDialog } from "@/components/lobby/CreateGameDialog";
import { useLobbyDeckSelection } from "@/components/lobby/useLobbyDeckSelection";
import { LeaveGameModal } from "@/components/game/modals";
import { Button } from "@/components/ui/button";
import { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useIsDesktop, useIsTouch } from "@/hooks/useBreakpoints";
import { leaveRoomWithClientAnalytics } from "@/lib/clientAnalyticsLobby";
import { useServerStore } from "@/stores/useServerStore";
import { useInviteStore } from "@/stores/useInviteStore";
import { useMultiplayerDraftStore } from "@/stores/useMultiplayerDraftStore";
import { useMultiplayerSealedStore } from "@/stores/useMultiplayerSealedStore";
import { useMultiplayerLimitedStore } from "@/stores/useMultiplayerLimitedStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { relayUsername } from "@/lib/relayUsername";
import { useOwnedDecks } from "@/hooks/useOwnedDecks";
import { startDraftAsHost, type DraftHostParticipant } from "@/game/draftHost";
import { buildEngineGameRouteState } from "@/game/engineGameLaunch";
import { localAiTableLaunch } from "@/game/localAiTable";
import { useGameStore } from "@/stores/useGameStore";
import { startMpSealed } from "@/game/sealedStart";
import { limitedGameLaunch, peekLimitedMatchReturn } from "@/game/limitedSession";
import { getDeckFingerprint } from "@/lib/decks";
import { getFormat } from "@/lib/formats";
import { ROUTES } from "@/lib/constants";
import {
  botUsername,
  chooseRandomBotDecks,
  chooseRandomBracketBotDecks,
  recentBotDeckNames,
  recordBotGame,
  type BotBracketFilter,
  type BotDeckChoice,
  type ExactBotBracket,
} from "@/components/lobby/randomBotDecks";
import { usePresetDecks } from "@/stores/usePresetDecksStore";
import { useCardPool } from "@/hooks/useCardPool";
import { peekSpawnedBots } from "@/lib/spawnedBots";
import { validateDeckSections } from "@/lib/formats";
import { cn } from "@/lib/utils";
import { getPlatform } from "@/platform";
import { DUPLICATE_USERNAME_ERROR_FRAGMENT, RELAY_FEATURE, START_GAME_FAILURE_CODES } from "@/types/server";
import type {
  DraftConfig,
  GameFormat,
  GameStartedPayload,
  RoomInfo,
  ServerErrorCode,
  ServerErrorPayload,
} from "@/types/server";
import type { Deck } from "@/protocol/deck";
import { toast } from "sonner";
import { Settings, Users } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { findOrHostLanRelay, isUnreachable } from "@/lib/lanRelay";
import { useTableAutoStart } from "@/components/lobby/useTableAutoStart";
import { canResumeHostedGame, tableController } from "@/components/lobby/tables.utils";
import {
  isActiveGameSessionAbandonmentPending,
  remoteGuestResumeAtPageLoad,
} from "@/lib/activeGameSession";
import { ANALYSIS_CONCURRENCY, commanderQueueDecks, completeDeckBracket } from "@/lib/queueDecks";
import { trackClientUiAction } from "@/lib/clientAnalyticsFunnel";

const START_GAME_ACK_TIMEOUT_MS = 5000;
function awaitGameStartedAck(roomId: string): Promise<void> {
  const events = getPlatform().events;
  return new Promise((resolve, reject) => {
    const unsubs: Array<() => void> = [];
    const cleanup = () => unsubs.forEach((fn) => fn());
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("server did not acknowledge StartGame in time"));
    }, START_GAME_ACK_TIMEOUT_MS);
    unsubs.push(
      events.on<GameStartedPayload>("server:game_started", (payload) => {
        if (payload.room_id !== roomId) return;
        clearTimeout(timeout);
        cleanup();
        resolve();
      }),
    );
    unsubs.push(
      events.on<ServerErrorPayload>("server:error", (payload) => {
        if (!START_GAME_FAILURE_CODES.has(payload.code as ServerErrorCode)) return;
        clearTimeout(timeout);
        cleanup();
        reject(new Error(payload.message || payload.code));
      }),
    );
  });
}
export default function Lobby() {
  const location = useLocation();
  const shareParams = new URLSearchParams(location.search);
  const sharedCode = shareParams.get("d");
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const isTouch = useIsTouch();
  const showDesktopPanel = isDesktop && !isTouch;
  const initialRouteState = location.state as {
    preferredSavedDeckId?: unknown;
    preferredHubDeckId?: unknown;
  } | null;
  const initialPreferredSavedDeckId =
    typeof initialRouteState?.preferredSavedDeckId === "string"
      ? initialRouteState.preferredSavedDeckId
      : undefined;
  const initialPreferredHubDeckId =
    typeof initialRouteState?.preferredHubDeckId === "string"
      ? initialRouteState.preferredHubDeckId
      : undefined;
  const {
    connected,
    connecting,
    error,
    username,
    playerId,
    rooms: relayRooms,
    currentRoom,
    roomPassword,
    hostingForgeRoom,
    players,
    gameStarted,
    gameRoomId,
    playerOrder,
    playerDecks,
    startingLife,
    connect,
    connectPreferred,
    switchingRelay,
    lanTarget,
    listRooms,
    listPlayers,
    joinRoom,
    leaveRoom,
    setDeckSelection,
    setReady,
    setFormat,
    setMaxPlayers,
    startGame,
    relayFeatures,
  } = useServerStore();
  const rooms = relayRooms.filter((room) => room.engine !== "Manabrew");
  const chatEnabled = relayFeatures.includes(RELAY_FEATURE.Chat);
  const pendingInviteCount = useInviteStore((s) => s.invites.length);
  const invitesEnabled = relayFeatures.includes(RELAY_FEATURE.RoomInvites);
  const prefs = usePreferencesStore();
  const accountHandle = useAuthStore((s) =>
    s.status === "signedIn" ? (s.account?.handle ?? null) : null,
  );
  const myUsername = username ?? relayUsername();
  const connectionState: ConnectionState = connected
    ? "connected"
    : connecting
      ? "connecting"
      : "disconnected";
  const savedDecks = useOwnedDecks();
  const lanTried = useRef(false);
  const lanDetail = lanTarget
    ? lanTarget.hosting
      ? "Hosting on your network"
      : `On your network · ${lanTarget.name ?? "nearby host"}`
    : undefined;
  const [settingUp, setSettingUp] = useState(false);
  const [creatingLabel, setCreatingLabel] = useState<string | null>(null);
  const [preferredSavedDeckId] = useState(initialPreferredSavedDeckId);
  const [preferredHubDeckId] = useState(initialPreferredHubDeckId);
  const lastPlayedSavedDeck = savedDecks.find((saved) => saved.id === prefs.lastPlayedDeckId);
  const roomFormatId = currentRoom?.format ? currentRoom.format.toLowerCase() : "standard";
  const roomDeckFormat = getFormat(roomFormatId)?.deckFormat ?? roomFormatId;
  const deckDialogPreSelectedId =
    preferredSavedDeckId ??
    (lastPlayedSavedDeck && (lastPlayedSavedDeck.deck.format ?? "standard") === roomDeckFormat
      ? lastPlayedSavedDeck.id
      : undefined);
  const [refreshingLobby, setRefreshingLobby] = useState(false);
  const [playersDrawerOpen, setPlayersDrawerOpen] = useState(false);
  const [botBusy, setBotBusy] = useState(false);
  const [botBracketFilter, setBotBracketFilter] = useState<BotBracketFilter>("3");
  const botBusyRef = useRef(false);
  const botPresets = usePresetDecks(currentRoom?.engine);
  const botFormat = getFormat(roomFormatId);
  const botOwnedDecks = savedDecks
    .map((saved) => saved.deck)
    .filter((deck) => (deck.format ?? "standard") === roomDeckFormat);
  const botCardPool = useCardPool(
    currentRoom && botFormat
      ? botOwnedDecks.map((deck) => ({
          input: { deck, commanderName: deck.commanders?.[0]?.identity.name },
          format: botFormat,
        }))
      : [],
  );
  const [startingLimited, setStartingLimited] = useState(false);
  const [startingGame, setStartingGame] = useState(false);
  const leavingRoomId = useServerStore((state) => state.leavingRoomId);
  const resumingHostedGame = useRef(false);
  const tableAnnouncement = useRef(0);
  const mySelection = useRef<{ deck: Deck; commanderName?: string } | null>(null);
  const [confirmLeaveHostedGame, setConfirmLeaveHostedGame] = useState(false);
  const deckSelection = useLobbyDeckSelection({
    room: currentRoom,
    username,
    onSelectPlayerDeck: (deck, commanderName, publishedDeckId) =>
      handleDeckSelection(deck.name, deck, commanderName, publishedDeckId),
  });
  useEffect(() => {
    if (currentRoom) {
      setPlayersDrawerOpen(false);
      setSettingUp(false);
    }
  }, [currentRoom]);
  useEffect(() => {
    if (!initialPreferredSavedDeckId && !initialPreferredHubDeckId) return;
    navigate(location.pathname, { replace: true, state: null });
  }, [initialPreferredHubDeckId, initialPreferredSavedDeckId, location.pathname, navigate]);
  // Leaving tears down the embedded Forge node (stopRoom), which kills the
  // game for everyone still playing — by design. Make the host confirm it.
  const handleLeaveRoom = () => {
    trackClientUiAction("lobby_leave");
    if (hostingForgeRoom && currentRoom?.status === "InGame") {
      setConfirmLeaveHostedGame(true);
      return;
    }
    void leaveRoomWithClientAnalytics();
  };
  const draftMode = useMultiplayerDraftStore((s) => s.mode);
  const draftSessionId = useMultiplayerDraftStore((s) => s.sessionId);
  const retainedKind = useMultiplayerLimitedStore((s) => s.kind);
  const retainedPhase = useMultiplayerLimitedStore((s) => s.phase);
  useEffect(() => {
    if (
      (draftMode === "drafting" && draftSessionId) ||
      (retainedKind === "draft" && retainedPhase !== "idle")
    ) {
      navigate(`${ROUTES.DRAFT}/multiplayer`);
    }
  }, [draftMode, draftSessionId, retainedKind, retainedPhase, navigate]);
  const sealedMode = useMultiplayerSealedStore((s) => s.mode);
  useEffect(() => {
    if (sealedMode === "building" || (retainedKind === "sealed" && retainedPhase !== "idle")) {
      navigate(`${ROUTES.SEALED}/multiplayer`);
    }
  }, [sealedMode, retainedKind, retainedPhase, navigate]);
  // Nobody answered where we were told to look. Somebody on this network may be
  // hosting, and if not, we can. Either way what comes back is an ordinary
  // relay and the rest of the lobby never learns which one it got.
  useEffect(() => {
    if (connected || connecting || !isUnreachable(error) || lanTried.current) return;
    // The retained remote match belongs to its original relay. A temporary
    // outage must not replace its identity/endpoint with a LAN lobby.
    if (remoteGuestResumeAtPageLoad()) return;
    const name = relayUsername();
    if (!name) return;
    lanTried.current = true;
    void findOrHostLanRelay().then(async (target) => {
      if (!target) return;
      await connect(target.host, target.port, name, target.password, true, true);
      if (!useServerStore.getState().error) useServerStore.getState().adoptLanTarget(target);
    });
  }, [connected, connecting, error, connect]);

  // Usually already connected by the home screen. When not, the store makes
  // the same choice it made there: a relay on this network, else the
  // configured one.
  const takeOver = Boolean(
    error && (error.includes(DUPLICATE_USERNAME_ERROR_FRAGMENT) || /another tab|somewhere else/.test(error)),
  );
  useEffect(() => {
    const name = relayUsername();
    if (connected || connecting || error || switchingRelay || !name) return;
    void connectPreferred(name);
  }, [
    connectPreferred,
    connected,
    connecting,
    error,
    switchingRelay,
    prefs.serverUsername,
    accountHandle,
  ]);

  // Poll lobby data every 5s while connected
  useEffect(() => {
    if (!connected) return;
    const id = setInterval(() => {
      listRooms();
      listPlayers();
    }, 5000);
    return () => clearInterval(id);
  }, [connected, listRooms, listPlayers]);
  useEffect(() => {
    if (!gameStarted || playerOrder.length === 0) return;
    if (!currentRoom || currentRoom.status !== "InGame") return;
    if (gameRoomId !== currentRoom.room_id) return;
    if (currentRoom.engine === "Manabrew" && peekLimitedMatchReturn()?.roomId === gameRoomId)
      return;
    const limitedLaunch = limitedGameLaunch({
      room_id: gameRoomId,
      game_id: useServerStore.getState().gameId,
      player_order: playerOrder,
      player_decks: playerDecks,
      starting_life: startingLife,
    });
    if (limitedLaunch) {
      navigate(ROUTES.PLAY, { replace: true, state: limitedLaunch });
      return;
    }
    if (currentRoom?.draft_config) {
      useServerStore.setState({ gameStarted: false });
      return;
    }
    if (currentRoom?.sealed_config) {
      useServerStore.setState({ gameStarted: false });
      if (currentRoom.status === "InGame" && username) {
        const room = currentRoom;
        const amHost = room.host === username;
        void startMpSealed({ room, username }).catch((err) => {
          toast.error(`Failed to open sealed pool: ${String(err)}`);
          if (amHost) {
            void useServerStore
              .getState()
              .endGame()
              .catch(() => {});
          }
        });
      }
      return;
    }
    const launch = buildEngineGameRouteState(
      username,
      currentRoom,
      playerOrder,
      playerDecks,
      startingLife,
    );
    if (launch.error) {
      useServerStore.setState({ gameStarted: false });
      toast.error(launch.error);
      // A failed client launch must not abandon a recoverable hosted Forge seat.
      if (currentRoom.hosted && currentRoom.engine === "Forge") return;
      if (currentRoom.host === username) {
        void useServerStore.getState().endGame();
      } else {
        void useServerStore.getState().leaveRoom();
      }
      return;
    }
    useServerStore.setState({ gameStarted: false });
    navigate(ROUTES.PLAY, { replace: true, state: launch.state });
  }, [
    gameStarted,
    gameRoomId,
    currentRoom,
    navigate,
    playerDecks,
    playerOrder,
    startingLife,
    username,
  ]);
  async function refreshLobbyData() {
    if (!connected || refreshingLobby) return;
    setRefreshingLobby(true);
    try {
      await Promise.all([listRooms(), listPlayers()]);
    } finally {
      setRefreshingLobby(false);
    }
  }
  async function handleJoinRoom(roomId: string, password?: string, format?: GameFormat) {
    trackClientUiAction("lobby_join");
    await joinRoom(roomId, password);
    if (format) await setFormat(format);
  }
  async function announceTable(deck: Deck) {
    const request = ++tableAnnouncement.current;
    const { currentRoom: room, username: currentUsername } = useServerStore.getState();
    const server = getPlatform().server;
    if (!room || !server || tableController(room) !== currentUsername) return;
    if (room.matchmade_bracket || room.status !== "Lobby") return;
    if (room.format !== "Commander" && room.format !== "Any") return;
    if (room.password_protected || room.draft_config || room.sealed_config) return;
    if (!useServerStore.getState().hasRelayFeature(RELAY_FEATURE.Matchmaking)) return;
    try {
      await server.announceTable(null);
      const [queued] = await commanderQueueDecks([deck]);
      const current = useServerStore.getState().currentRoom;
      if (
        request !== tableAnnouncement.current ||
        current?.room_id !== room.room_id ||
        current.status !== "Lobby" ||
        tableController(current) !== useServerStore.getState().username
      )
        return;
      if (queued) await server.announceTable(queued.bracket);
    } catch {
      if (request === tableAnnouncement.current)
        toast.error("Could not find queued players for your table. You can still invite friends.");
    }
  }
  async function handleDeckSelection(
    deckName: string,
    deck: Deck,
    commanderName?: string,
    publishedDeckId?: string,
  ) {
    await setDeckSelection(deckName, deck, commanderName, publishedDeckId);
    mySelection.current = { deck, commanderName };
    const fingerprint = getDeckFingerprint(deck);
    const savedId = savedDecks.find((saved) => getDeckFingerprint(saved.deck) === fingerprint)?.id;
    if (savedId) prefs.setLastPlayedDeckId(savedId);
    if (currentRoom && username === tableController(currentRoom)) {
      await setReady(true);
    }
    void announceTable(deck);
  }
  async function handleStartGame() {
    const room = currentRoom;
    if (!room || startingGame || botBusyRef.current || deckSelection.busy) return;
    trackClientUiAction("lobby_start");
    setStartingGame(true);
    const local = localAiTableLaunch(room, username, hostingForgeRoom, mySelection.current);
    if (local) {
      try {
        const started = await useGameStore
          .getState()
          .startGame(
            "match",
            local.playerDeck,
            local.formatId,
            local.commanderName,
            local.opponentDecks,
            "Forge",
          );
        if (started) {
          recordBotGame(local.opponentDecks.map((deck) => deck.name));
          navigate(ROUTES.PLAY);
        }
      } finally {
        setStartingGame(false);
      }
      return;
    }
    const ackPromise = awaitGameStartedAck(room.room_id);
    ackPromise.catch(() => {});
    try {
      await startGame();
      await ackPromise;
      recordBotGame(
        room.players.flatMap((player) =>
          player.is_bot && player.selected_deck_name ? [player.selected_deck_name] : [],
        ),
      );
    } catch (e) {
      toast.error(`Failed to start game: ${String(e)}`);
    } finally {
      setStartingGame(false);
    }
  }
  async function handleResumeHostedGame() {
    const state = useServerStore.getState();
    const room = state.currentRoom;
    const server = getPlatform().server;
    if (
      !server ||
      !room ||
      resumingHostedGame.current ||
      startingGame ||
      state.gameStarted ||
      useGameStore.getState().isGameActive ||
      isActiveGameSessionAbandonmentPending() ||
      !canResumeHostedGame(
        room,
        state.playerId,
        state.players,
        state.username,
        state.connected,
        state.leavingRoomId,
      )
    )
      return;
    resumingHostedGame.current = true;
    setStartingGame(true);
    const ack = awaitGameStartedAck(room.room_id);
    ack.catch(() => {});
    try {
      await server.requestResync();
      await ack;
    } catch {
      toast.error("Could not resume the game. Your table has not been ended. Try again.");
    } finally {
      resumingHostedGame.current = false;
      setStartingGame(false);
    }
  }
  async function handleStartDraft() {
    const room = currentRoom;
    if (!room || !username) return;
    const config: DraftConfig | undefined = room.draft_config;
    if (!config) {
      toast.error(`This room has no draft config \u2014 recreate it as a Draft room.`);
      return;
    }
    if (!relayFeatures.includes(RELAY_FEATURE.LimitedSessionRecovery)) {
      toast.error("Update the relay before starting a recoverable Limited session.");
      return;
    }
    if (config.pick_seconds && !relayFeatures.includes(RELAY_FEATURE.LimitedDraftClocks)) {
      toast.error("Update the relay before starting a timed draft.");
      return;
    }
    setStartingLimited(true);
    try {
      const participants: DraftHostParticipant[] = room.players
        .filter((p) => p.username !== username)
        .map((p) => ({ playerSlot: p.username, displayName: p.username, isBot: p.is_bot }));
      const ackPromise = awaitGameStartedAck(room.room_id);
      ackPromise.catch(() => {});
      try {
        await startGame("Draft");
        await ackPromise;
      } catch (e) {
        toast.error(`Failed to start draft: ${String(e)}`);
        return;
      }
      const result = await startDraftAsHost({
        roomId: room.room_id,
        hostSlot: username,
        hostName: username,
        participants,
        config: {
          setCode: config.set_code,
          cubeId: config.cube_id,
          cubeName: config.cube_name,
          podSize: room.max_players,
          rounds: config.rounds,
          picksPerPass: config.picks_per_pass,
          seed: config.seed,
          pickSeconds: config.pick_seconds,
          fillWithBots: config.fill_with_bots,
        },
      });
      if (!result.ok) {
        toast.error(`Failed to start draft: ${result.error}`);
        await useServerStore
          .getState()
          .endGame()
          .catch(() => {});
      }
    } finally {
      setStartingLimited(false);
    }
  }
  async function handleStartSealed() {
    const room = currentRoom;
    if (!room || !username) return;
    if (!room.sealed_config) {
      toast.error(`This room has no sealed config \u2014 recreate it as a Sealed room.`);
      return;
    }
    if (!relayFeatures.includes(RELAY_FEATURE.LimitedSessionRecovery)) {
      toast.error("Update the relay before starting a recoverable Limited session.");
      return;
    }
    setStartingLimited(true);
    try {
      const ackPromise = awaitGameStartedAck(room.room_id);
      ackPromise.catch(() => {});
      try {
        await startGame("Sealed");
        await ackPromise;
      } catch (e) {
        toast.error(`Failed to start sealed: ${String(e)}`);
      }
    } finally {
      setStartingLimited(false);
    }
  }
  function botLobby(roomId: string) {
    const room = useServerStore.getState().currentRoom;
    return room?.room_id === roomId &&
      room.status === "Lobby" &&
      room.format !== "Any" &&
      !room.draft_config &&
      !room.sealed_config &&
      tableController(room) === username
      ? room
      : null;
  }

  async function waitForBotSeat(
    roomId: string,
    botName: string,
    present: boolean,
    deckName?: string,
  ) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const room = botLobby(roomId);
      if (!room) throw new Error("The table changed.");
      const player = room.players.find((p) => p.username === botName);
      if (
        present
          ? player?.is_bot &&
            player.connected &&
            player.ready &&
            player.selected_deck_name &&
            (!deckName || player.selected_deck_name === deckName)
          : !player
      )
        return;
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(present ? "Bot did not become ready." : "Bot did not leave the table.");
  }

  async function runBotAction(action: () => Promise<void>) {
    if (botBusyRef.current || startingGame || deckSelection.busy) return;
    botBusyRef.current = true;
    setBotBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      botBusyRef.current = false;
      setBotBusy(false);
    }
  }

  async function spawnBot(roomId: string, choice: BotDeckChoice, seatIndex?: number) {
    const room = botLobby(roomId);
    const server = getPlatform().server;
    if (!room || !server || room.players.length >= room.max_players) {
      throw new Error("No open seat at this table.");
    }
    const botName = botUsername([
      ...room.players.map((player) => player.username),
      ...players.map((player) => player.username),
      ...peekSpawnedBots(roomId).map((bot) => bot.username),
    ]);
    await deckSelection.spawnBot({
      roomId,
      roomPassword: useServerStore.getState().roomPassword,
      ...(seatIndex !== undefined && relayFeatures.includes(RELAY_FEATURE.RoomSeats)
        ? { seatIndex }
        : {}),
      username: botName,
      deckName: choice.name,
      deck: choice.deck,
      commanderName: choice.commanderName ?? null,
    });
    try {
      await waitForBotSeat(roomId, botName, true, choice.name);
    } catch (error) {
      await deckSelection.removeBot(botName);
      throw error;
    }
  }

  function botDeckChoices(): BotDeckChoice[] {
    const format = botFormat;
    if (!format) return [];
    const asChoice = (deck: Deck): BotDeckChoice => ({
      name: deck.name,
      deck,
      commanderName: deck.commanders?.[0]?.identity.name,
    });
    const eligible = (deck: Deck) =>
      (deck.format ?? "standard") === roomDeckFormat &&
      deck.cards.length > 0 &&
      (!format.deckRules.requiresCommander || !!deck.commanders?.[0]?.identity.name);
    return [
      ...botOwnedDecks.filter(
        (deck) =>
          eligible(deck) &&
          validateDeckSections(
            { deck, commanderName: deck.commanders?.[0]?.identity.name },
            format,
            botCardPool,
          ).legal,
      ),
      ...botPresets.filter(eligible),
    ].map(asChoice);
  }

  function handleRandomBots(
    fill: boolean, replace?: string, seatIndex?: number, exactBracket?: ExactBotBracket,
  ) {
    if (!currentRoom || !botFormat) return;
    const roomId = currentRoom.room_id;
    const candidates = botDeckChoices();
    const matchesAutoFill = (room: RoomInfo) =>
      exactBracket === undefined ||
      (!room.hosted && room.format === "Commander" &&
        room.matchmade_bot_fill && room.matchmade_bracket === exactBracket);
    return runBotAction(async () => {
      const room = botLobby(roomId);
      if (!room || room.format !== currentRoom.format || !matchesAutoFill(room)) return;
      const count = fill ? room.max_players - room.players.length : 1;
      const filter = room.format === "Commander" ? (exactBracket ?? botBracketFilter) : "all";
      const occupied = (live: RoomInfo) => {
        const bots = peekSpawnedBots(roomId);
        return {
          names: [
            ...live.players.flatMap((player) =>
              player.selected_deck_name ? [player.selected_deck_name] : [],
            ),
            ...bots.flatMap((bot) => (bot.deckName ? [bot.deckName] : [])),
          ],
          decks: [
            ...bots.flatMap((bot) => (bot.deck ? [bot.deck] : [])),
            ...(mySelection.current ? [mySelection.current.deck] : []),
          ],
        };
      };
      const initial = occupied(room);
      const selection = await chooseRandomBracketBotDecks(
        candidates,
        count,
        initial.names,
        initial.decks,
        filter,
        completeDeckBracket,
        ANALYSIS_CONCURRENCY,
        Math.random,
        recentBotDeckNames(),
      );
      const latest = botLobby(roomId);
      if (!latest || latest.format !== room.format || !matchesAutoFill(latest)) return;
      const knownBots = peekSpawnedBots(roomId);
      const liveOccupied = occupied(latest);
      const chosen = chooseRandomBotDecks(
        selection.chosen,
        fill ? latest.max_players - latest.players.length : 1,
        liveOccupied.names,
        liveOccupied.decks,
      );
      if (selection.unrated) toast.info("Some decks could not be rated and were excluded.");
      if (!chosen.length) {
        toast.warning(
          filter === "all"
            ? "No different eligible deck is available."
            : "No different eligible deck matches the selected bracket.",
        );
        return;
      }
      if (replace) {
        const server = getPlatform().server;
        const previous = knownBots.find((bot) => bot.username === replace);
        if (
          !server ||
          !previous ||
          !deckSelection.ownedBots.includes(replace) ||
          !latest.players.some((player) => player.username === replace && player.is_bot)
        ) {
          throw new Error("This bot is not controlled by you.");
        }
        const choice = chosen[0];
        await server.updateAiBotDeck({
          ...previous,
          deckName: choice.name,
          deck: choice.deck,
          commanderName: choice.commanderName ?? null,
        });
        await waitForBotSeat(roomId, replace, true, choice.name);
        return;
      }
      for (const choice of chosen) {
        const live = botLobby(roomId);
        if (!live || live.format !== room.format || !matchesAutoFill(live) ||
            live.players.length >= live.max_players) break;
        const liveOccupied = occupied(live);
        if (!chooseRandomBotDecks([choice], 1, liveOccupied.names, liveOccupied.decks).length)
          continue;
        if (
          seatIndex !== undefined &&
          live.players.some((player, index) => (player.seat_index ?? index) === seatIndex)
        ) {
          throw new Error("The selected seat is no longer open.");
        }
        await spawnBot(roomId, choice, seatIndex);
      }
      if (chosen.length < count)
        toast.info(
          filter === "all"
            ? "Not enough different decks to fill every seat."
            : "Not enough different decks in the selected bracket to fill every seat.",
        );
    });
  }
  async function handleSetMaxPlayers(maxPlayers: number) {
    trackClientUiAction("lobby_max_players");
    try {
      await setMaxPlayers(maxPlayers);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Failed to change player count.`);
    }
  }
  useTableAutoStart({
    room: currentRoom,
    username,
    canAct: !botBusy && !startingGame && !deckSelection.busy,
    canFillBots: !!currentRoom && !currentRoom.hosted &&
      currentRoom.format === "Commander" && currentRoom.matchmade_bot_fill === true &&
      currentRoom.players.length < currentRoom.max_players &&
      botDeckChoices().length > 0,
    fillBots: (bracket) => handleRandomBots(true, undefined, undefined, bracket),
    start: handleStartGame,
  });
  return (
    <div className="flex h-full w-full min-h-0 pb-[max(0px,calc(100dvh-var(--visual-viewport-height)-var(--visual-viewport-top)))]">
      <div className="flex min-w-0 flex-1 flex-col">
        {sharedCode !== null && (
          <SharedDeckLobby
            key={sharedCode}
            code={sharedCode}
            roomId={shareParams.get("room")}
            canSelect={
              !deckSelection.busy &&
              !deckSelection.open &&
              deckSelection.selectedUsername === username
            }
            onSelect={deckSelection.selectDeck}
          />
        )}
        {(!connected || (!showDesktopPanel && !!myUsername)) && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 px-4 py-2 sm:px-6 lg:px-8">
            {!connected && error && (
              <Button size="sm" variant="outline" onClick={() => connectPreferred(relayUsername(), takeOver)}>
                {takeOver ? "Take over session" : "Retry connection"}
              </Button>
            )}
            {!connected && !connecting && (
              <Button size="sm" variant="ghost" onClick={() => navigate(ROUTES.SETTINGS)}>
                <Settings /> Multiplayer settings
              </Button>
            )}
            {myUsername && (
              <Button
                size="sm"
                variant="ghost"
                className="md:pointer-fine:hidden"
                onClick={() => setPlayersDrawerOpen(true)}
                title={`Show players and chat`}
              >
                <Users /> {chatEnabled ? `Players & chat` : `Players`}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-ui-meta",
                    pendingInviteCount > 0
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {pendingInviteCount > 0 ? pendingInviteCount : players.length}
                </span>
              </Button>
            )}
          </div>
        )}

        <div className="flex-1 min-h-0">
          {settingUp && !currentRoom ? (
            <TableSetup
              username={myUsername}
              onClose={() => setSettingUp(false)}
              onCreatingChange={setCreatingLabel}
            />
          ) : creatingLabel ? (
            <TableCreatingSplash label={creatingLabel} />
          ) : currentRoom?.matchmade_bracket && !currentRoom.table_bracket ? (
            <TableCreatingSplash label="Starting your game" />
          ) : (
            <TablesList
              onWatchRoom={(roomId, password) =>
                useServerStore.getState().joinRoom(roomId, password, true)
              }
              rooms={rooms}
              currentRoom={currentRoom}
              roomPassword={roomPassword}
              username={username}
              onNewGame={() => {
                trackClientUiAction("lobby_new_table");
                setSettingUp(true);
              }}
              onRefresh={() => {
                trackClientUiAction("lobby_refresh");
                return refreshLobbyData();
              }}
              refreshing={refreshingLobby}
              refreshDisabled={!connected || connecting}
              disabled={!connected || connecting}
              onJoinRoom={handleJoinRoom}
              onLeaveRoom={handleLeaveRoom}
              onSetReady={(ready) => {
                trackClientUiAction("lobby_ready");
                return setReady(ready);
              }}
              onSetFormat={(format) => {
                trackClientUiAction("lobby_format");
                return setFormat(format);
              }}
              onSetMaxPlayers={handleSetMaxPlayers}
              deckSelection={{
                selectedUsername: deckSelection.selectedUsername,
                onSelectSeat: (...args: Parameters<typeof deckSelection.selectSeat>) => {
                  trackClientUiAction("lobby_seat");
                  return deckSelection.selectSeat(...args);
                },
                busy: deckSelection.busy,
              }}
              onStartGame={handleStartGame}
              onResumeGame={
                canResumeHostedGame(
                  currentRoom,
                  playerId,
                  players,
                  username,
                  connected,
                  leavingRoomId,
                )
                  ? handleResumeHostedGame
                  : undefined
              }
              onStartDraft={() => {
                trackClientUiAction("lobby_start_limited");
                return handleStartDraft();
              }}
              onStartSealed={() => {
                trackClientUiAction("lobby_start_limited");
                return handleStartSealed();
              }}
              startingLimited={startingLimited}
              startingGame={startingGame}
              onAddBot={(seatIndex) => {
                trackClientUiAction("lobby_add_bot");
                return deckSelection.addBot(seatIndex);
              }}
              onRemoveBot={(botUsername) => {
                trackClientUiAction("lobby_remove_bot");
                return deckSelection.removeBot(botUsername);
              }}
              botBracketFilter={botBracketFilter}
              onBotBracketFilterChange={setBotBracketFilter}
              onFillBots={() => handleRandomBots(true)}
              onRandomBot={(seatIndex) => handleRandomBots(false, undefined, seatIndex)}
              onRerollBot={(botName) => handleRandomBots(false, botName)}
              botBusy={botBusy || deckSelection.busy}
              mySpawnedBots={deckSelection.ownedBots}
            />
          )}
        </div>
      </div>

      {myUsername && (
        <aside className="hidden w-80 shrink-0 flex-col md:pointer-fine:flex lg:w-96">
          <div className="m-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card/70 shadow-sm backdrop-blur-md">
            <LobbySidePanel
              players={players}
              rooms={rooms}
              currentRoom={currentRoom}
              currentPlayerId={playerId}
              currentUsername={myUsername}
              connectionState={connectionState}
              chatEnabled={chatEnabled}
              invitesEnabled={invitesEnabled}
              connectionDetail={lanDetail}
              onJoinRoom={handleJoinRoom}
            />
          </div>
        </aside>
      )}

      {myUsername && (
        <Sheet open={playersDrawerOpen} onOpenChange={setPlayersDrawerOpen}>
          <SheetContent side="right" className="w-80 max-w-[88vw] p-0 sm:w-96">
            <SheetTitle className="sr-only">Players and chat</SheetTitle>
            <LobbySidePanel
              players={players}
              rooms={rooms}
              currentRoom={currentRoom}
              currentPlayerId={playerId}
              currentUsername={myUsername}
              connectionState={connectionState}
              chatEnabled={chatEnabled}
              invitesEnabled={invitesEnabled}
              layout="tabs"
              connectionDetail={lanDetail}
              onJoinRoom={handleJoinRoom}
            />
          </SheetContent>
        </Sheet>
      )}

      {currentRoom && deckSelection.open && (
        <CreateGameDialog
          open
          onOpenChange={deckSelection.setOpen}
          mode="lobby"
          engineKind={currentRoom.engine}
          forcedFormatId={roomFormatId}
          preSelectedDeck={deckSelection.selectedDeck}
          preSelectedDeckId={
            deckSelection.selectedUsername === username ? deckDialogPreSelectedId : undefined
          }
          preSelectedHubDeckId={
            deckSelection.selectedUsername === username ? preferredHubDeckId : undefined
          }
          target={deckSelection.selectedUsername === username ? "player" : "bot"}
          onStart={(deck, _formatId, commanderName, _playerCount, publishedDeckId) => {
            trackClientUiAction(
              deckSelection.selectedUsername === username ? "lobby_deck" : "lobby_bot_deck",
            );
            return deckSelection.selectDeck(deck, commanderName, publishedDeckId);
          }}
        />
      )}

      {confirmLeaveHostedGame && (
        <LeaveGameModal
          onStay={() => setConfirmLeaveHostedGame(false)}
          onLeave={async () => {
            await leaveRoom();
            setConfirmLeaveHostedGame(false);
          }}
        />
      )}
    </div>
  );
}
