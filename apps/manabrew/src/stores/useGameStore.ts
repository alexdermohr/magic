import { ROUTES } from "@/lib/constants";
import {
  classifyOfflineStartupFailure,
  noteOfflineResumeEvent,
} from "@/lib/offlineResumeDiagnostics";
import { beginGame, noteAnswerSent } from "@/lib/engineTelemetry";
import { setErrorReportingEngine } from "@/lib/errorReporting";
import {
  engineReportGameId,
  forgeHostLabel,
  localEngineLabel,
  reportEngineStats,
  roomEngineLabel,
} from "@/lib/engineStatsReport";
import {
  abandonOfflineGame,
  beginOfflineGame,
  currentOfflineGameId,
  reportOfflineGame,
} from "@/lib/offlinePlayRecord";
import { offlineSeats } from "@/lib/offlineSeats";
import { announceLocalGame, clearLocalGame } from "@/lib/localGamePresence";
import { create } from "zustand";
import { devtools } from "zustand/middleware";
import { toast } from "sonner";
import {
  BroadcastRoomHost,
  getSelectedGameRuntime,
  resetSelectedGameRuntime,
  selectGameRuntime,
  startManualRoomSync,
  stopManualRoomSync as stopActiveManualRoomSync,
  IronsmithUnsupportedDeckError,
} from "@/game";
import { getFormat } from "@/lib/formats";
import {
  armActiveGameSession,
  clearActiveGameSession,
  peekActiveGameSession,
} from "@/lib/activeGameSession";
import {
  startHostedAiGame,
  startTauriForgeAiGame,
  stopLocalHostedAiRelay,
} from "@/game/hostedAiPlay";
import { isHostedEngineAvailable } from "@/config/webRuntimeConfig";
import {
  beginForgeWasmTrial,
  hasForgeWasmVerdict,
  isForgeWasmSupported,
  recordForgeWasmVerdict,
} from "@/lib/forgeWasm";
import {
  FORGE_START_TIMEOUT_MESSAGE,
  firstGameSignal,
  withForgeStartTimeout,
} from "@/game/forgeWasmValidation";
import { getPlatform } from "@/platform";
import { peek as peekGauntletMatch, clear as clearGauntletMatch } from "@/lib/gauntletReturn";
import { applyPrompt } from "./gameStore.constants";
import { DEFAULT_STARTING_LIFE, useServerStore } from "./useServerStore";
import { useMultiplayerLimitedStore } from "./useMultiplayerLimitedStore";
import { isTauriForgeRoomAvailable } from "./useForgeRoomAvailabilityStore";
import { usePreferencesStore } from "./usePreferencesStore";
import type { ClientCardDto, ClientGameView, GameState } from "./gameStore.types";
import type { DirectiveInput, Prompt, PromptOutput } from "@/protocol";
import type { Deck, DeckCard } from "@/protocol/deck";
import type { EngineKind } from "@/types/server";
import type { ForgeRecoverySave } from "@/lib/forgeAutoResumeStore";
import { GAME_CARD_DEFAULTS } from "@/lib/gameCard";
import { normalizeCardCosmetics } from "@/lib/cardCosmetics";
import type { GameRuntime, ManualTabletopApi } from "@/game";
import { withResolvedDeckName } from "@/lib/deckName";
export type { GameConfig, GameState, DeferredSnapshot } from "./gameStore.types";
let gameLaunchGeneration = 0;
let gameLaunchInFlight: number | null = null;
let gameEndInFlight: Promise<void> | null = null;
let gameLaunchWaiting = 0;
const FORGE_COMPILE_RECOVERY_TOAST = "forge-compile-recovery";

// Never let a slow teardown silently strand the user's next start. A timed-out
// wait must NOT release the teardown barrier: the old runtime still owns it.
async function waitForGameEnd(): Promise<boolean> {
  const closing = gameEndInFlight;
  if (!closing) return true;
  const generation = gameLaunchGeneration;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const finished = await Promise.race([
      closing.then(() => true),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), 12_000);
      }),
    ]);
    if (generation !== gameLaunchGeneration) return false;
    if (!finished)
      toast.error("The previous game is still closing. If it does not finish, reopen Manabrew.");
    return finished;
  } catch (error) {
    console.warn("Previous game teardown failed:", error);
    if (generation === gameLaunchGeneration)
      toast.error("Could not finish closing the previous game.");
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
export function cancelPendingGameLaunch(): void {
  if (gameLaunchInFlight !== null || gameLaunchWaiting > 0) {
    if (!useGameStore.getState().isMultiplayer)
      noteOfflineResumeEvent("offline_launch_cancelled", undefined, "route_cleanup");
    if (gameEndInFlight) gameLaunchGeneration += 1;
    void useGameStore
      .getState()
      .endGame()
      .catch((error) => console.warn("Could not cancel pending game launch:", error));
  }
}
class GameLaunchCancelledError extends Error {}
function isManualTabletopApi(runtime: GameRuntime): runtime is GameRuntime & {
  api: ManualTabletopApi;
} {
  return runtime.capabilities.manualTabletop && "applyManualAction" in runtime.api;
}
function manualZoneCard(card: DeckCard, playerId: string, zoneId: string): ClientCardDto {
  const { identity, ...rest } = card;
  return {
    ...GAME_CARD_DEFAULTS,
    ...rest,
    id: `manual-card-${crypto.randomUUID()}`,
    identity: {
      name: identity.name,
      setCode: identity.setCode,
      cardNumber: identity.cardNumber,
      isToken: false,
    },
    foil: identity.foil ?? false,
    cosmetics: normalizeCardCosmetics(identity.cosmetics),
    controllerId: playerId,
    ownerId: playerId,
    zoneId,
    tapped: false,
    power: card.power ?? null,
    toughness: card.toughness ?? null,
    keywords: card.keywords ?? [],
    isDoubleFaced: card.isDoubleFaced ?? false,
  };
}
function seedManualDeck(
  gameView: ClientGameView,
  deck: Deck,
): {
  gameView: ClientGameView;
  libraries: Record<string, ClientCardDto[]>;
} {
  const playerId = gameView.players[0]?.id ?? "player-0";
  const openingHandSize = Math.min(7, deck.cards.length);
  const hand = deck.cards
    .slice(0, openingHandSize)
    .map((card) => manualZoneCard(card, playerId, "hand"));
  const library = deck.cards
    .slice(openingHandSize)
    .map((card) => manualZoneCard(card, playerId, "library"));
  const commandZone = (deck.commanders ?? []).map((card) =>
    manualZoneCard(card, playerId, "command"),
  );
  return {
    gameView: {
      ...gameView,
      players: gameView.players.map((player) =>
        player.id === playerId
          ? {
              ...player,
              hand,
              commandZone,
              libraryCount: library.length,
            }
          : player,
      ),
    },
    libraries: {
      [playerId]: library,
    },
  };
}
async function initializeGame({
  deck,
  opponentDecks,
  formatId,
  set,
  get,
  commanderName,
  engine,
  recovery,
  isLaunchCurrent,
}: {
  deck: Deck;
  opponentDecks?: Deck[];
  formatId?: string;
  commanderName?: string;
  engine?: EngineKind;
  recovery?: ForgeRecoverySave;
  set: (partial: Partial<GameState>) => void;
  get: () => GameState;
  isLaunchCurrent: () => boolean;
}): Promise<void> {
  deck = withResolvedDeckName(deck);
  const selectedFormatId = formatId ?? deck.format ?? "standard";
  const format = getFormat(selectedFormatId);
  const startingLife = format?.deckRules.startingLife ?? DEFAULT_STARTING_LIFE;
  const platformType = getPlatform().type;
  const tauriForgeRoomAvailable = platformType === "tauri" && isTauriForgeRoomAvailable();
  const useHostedForge =
    (platformType === "tauri" && !tauriForgeRoomAvailable) ||
    (platformType === "web" && !isForgeWasmSupported() && isHostedEngineAvailable());
  if (recovery && (platformType !== "web" || engine !== "Forge" || useHostedForge)) {
    throw new Error("Saved Forge game requires this browser's offline WebAssembly engine.");
  }
  setErrorReportingEngine(null);
  if (engine === "Forge" && opponentDecks?.length && (tauriForgeRoomAvailable || useHostedForge)) {
    const launchForge = tauriForgeRoomAvailable ? startTauriForgeAiGame : startHostedAiGame;
    set({
      isGameActive: true,
      activeEngine: "Forge",
      fatalError: null,
      engineCrash: null,
      gameView: null,
      currentPrompt: null,
      protocolError: null,
      deferredQueue: [],
      isFlashing: false,
      isWaitingForResponse: false,
      seatAddressedStates: false,
      relinquishedPriority: false,
      recording: { type: "off" },
      repeatVote: null,
      gameConfig: { formatId: selectedFormatId, startingLife },
      isPrefetchingCards: true,
      cardPrefetchProgress: null,
      isRenderingCards: false,
      debugInfo: "Starting Forge engine...",
    });
    let hosted: Awaited<ReturnType<typeof launchForge>> | null = null;
    try {
      const hostedLaunch = await launchForge({
        playerDeck: deck,
        opponentDecks,
        formatId: selectedFormatId,
        commanderName: commanderName ?? null,
        aiController: usePreferencesStore.getState().aiController,
      });
      hosted = hostedLaunch;
      if (!isLaunchCurrent()) {
        await useServerStore.getState().leaveRoom();
        throw new GameLaunchCancelledError();
      }
      const hostedRoom = useServerStore.getState().currentRoom;
      armActiveGameSession({
        roomId: hostedLaunch.roomId,
        gameId: hostedLaunch.gameId,
        isHost: false,
        username: hostedLaunch.username,
        gauntletId: get().gauntletId ?? undefined,
        ownsForgeHost: hostedLaunch.ownsForgeHost,
        reconnectTimeoutS:
          hostedRoom?.room_id === hostedLaunch.roomId ? hostedRoom.reconnect_timeout_s : undefined,
        relayHost: hostedLaunch.relay?.host,
        relayPort: hostedLaunch.relay?.port,
        relayPassword: hostedLaunch.relay?.password,
      });
      resetSelectedGameRuntime();
      const hostedRuntime = getSelectedGameRuntime();
      const hostedDecks: Record<string, Deck> = {};
      hostedLaunch.playerOrder.forEach((_, index) => {
        hostedDecks[`player-${index}`] = hostedLaunch.decks[index];
      });
      if (tauriForgeRoomAvailable) {
        void beginOfflineGame({
          engine: forgeHostLabel(true),
          format: selectedFormatId,
          startingLife: hostedLaunch.startingLife,
          decks: hostedDecks,
        });
      }
      set({
        isMultiplayer: true,
        isHost: false,
        myPlayerSlot: `player-${hostedLaunch.enginePlayerIndex}`,
        gameDecks: hostedDecks,
        debugInfo: "Joining Forge engine...",
      });
      // Forge runs on the node, or in the desktop app's own host — never in
      // this tab, and never under a "forge" runtime, so the launch is the only
      // place that can name it.
      beginGame(forgeHostLabel(tauriForgeRoomAvailable));
      setErrorReportingEngine(forgeHostLabel(tauriForgeRoomAvailable));
      await hostedRuntime.api.startMultiplayerGame({
        playerNames: hostedLaunch.playerOrder,
        decks: hostedLaunch.decks,
        commanderNames: hostedLaunch.commanderNames,
        enginePlayerIndex: hostedLaunch.enginePlayerIndex,
        localIsHost: false,
        startingLife: hostedLaunch.startingLife,
      });
      if (!isLaunchCurrent()) {
        await hostedRuntime.api.endGame();
        throw new GameLaunchCancelledError();
      }
      set({ debugInfo: "Forge game started." });
      return;
    } catch (error) {
      if (hosted) {
        abandonOfflineGame();
        clearActiveGameSession();
        await useServerStore.getState().leaveRoom();
        if (hosted.relay) await stopLocalHostedAiRelay();
      }
      if (error instanceof GameLaunchCancelledError) throw error;
      if (!isLaunchCurrent()) throw new GameLaunchCancelledError();
      set({ isMultiplayer: false, isHost: false });
      throw error;
    }
  }
  const gameDecks: Record<string, Deck> = { "player-0": deck };
  (opponentDecks ?? []).forEach((opponentDeck, index) => {
    gameDecks[`player-${index + 1}`] = opponentDeck;
  });
  const runtime = getSelectedGameRuntime();
  set({
    isGameActive: true,
    activeEngine: engine ?? null,
    fatalError: null,
    engineCrash: null,
    ironsmithDeckError: null,
    gameView: null,
    currentPrompt: null,
    protocolError: null,
    deferredQueue: [],
    isFlashing: false,
    isWaitingForResponse: false,
    seatAddressedStates: false,
    relinquishedPriority: false,
    recording: { type: "off" },
    repeatVote: null,
    myPlayerSlot: "player-0",
    selfConceded: false,
    gameConfig: { formatId: selectedFormatId, startingLife },
    gameDecks,
    isPrefetchingCards: true,
    cardPrefetchProgress: null,
    isRenderingCards: false,
    debugInfo: "Starting engine...",
  });
  const engineLabel = engine === "Forge" ? "forge-wasm" : localEngineLabel();
  beginGame(engineLabel);
  announceLocalGame("Singleplayer");
  void beginOfflineGame({
    engine: engineLabel,
    format: selectedFormatId ?? null,
    startingLife,
    decks: gameDecks,
  });
  setErrorReportingEngine(engineLabel);
  const firstForgeStart =
    !recovery && engine === "Forge" && platformType === "web" && !hasForgeWasmVerdict();
  const firstPrompt = firstForgeStart ? firstGameSignal(true) : null;
  let trialStarted = false;
  let launchOpen = true;
  try {
    const start = runtime.api.startGame({
      deck,
      startingLife,
      commanderName: commanderName ?? null,
      opponentDecks: opponentDecks ?? null,
      engine,
      aiController: recovery ? "forge" : usePreferencesStore.getState().aiController,
      formatId: selectedFormatId,
      gauntletId: get().gauntletId,
      recovery,
      onLocalForgeDispatch: firstForgeStart
        ? () => {
            if (!launchOpen || !isLaunchCurrent()) throw new GameLaunchCancelledError();
            beginForgeWasmTrial();
            trialStarted = true;
          }
        : undefined,
    });
    const result = await (firstPrompt
      ? withForgeStartTimeout(start.then((started) => firstPrompt.signal.then(() => started)))
      : start);
    if (!isLaunchCurrent()) {
      await runtime.api.endGame();
      throw new GameLaunchCancelledError();
    }
    set({ debugInfo: `Game started: ${result}.` });
    if (trialStarted) recordForgeWasmVerdict(true);
  } catch (error) {
    launchOpen = false;
    const startupFailure = classifyOfflineStartupFailure(error);
    const preflightRefusal =
      startupFailure === "release_mismatch" || startupFailure === "ownership_conflict";
    if (!isLaunchCurrent() && !(error instanceof GameLaunchCancelledError)) {
      throw new GameLaunchCancelledError();
    }
    // An acknowledged worker may still be waiting for its first playable
    // prompt when validation times out. Stop it without clearing a real save.
    if (trialStarted && isLaunchCurrent() && !preflightRefusal) {
      runtime.api.abortPendingForgeStart?.();
    }
    // A launch that never became a game must not be reported as the next one.
    abandonOfflineGame();
    clearLocalGame();
    if (
      trialStarted &&
      isHostedEngineAvailable() &&
      !(error instanceof GameLaunchCancelledError) &&
      !preflightRefusal
    ) {
      const message = error instanceof Error ? error.message : String(error);
      recordForgeWasmVerdict(
        false,
        message === FORGE_START_TIMEOUT_MESSAGE ? "timeout" : "engine",
        message,
      );
      return initializeGame({
        deck,
        opponentDecks,
        formatId,
        set,
        get,
        commanderName,
        engine,
        isLaunchCurrent,
      });
    }
    throw error;
  } finally {
    launchOpen = false;
    firstPrompt?.stop();
  }
}
async function sendRepeatDirective(directive: DirectiveInput): Promise<void> {
  const { myPlayerSlot } = useGameStore.getState();
  if (!myPlayerSlot) throw new Error("No local player is available to record actions.");
  await getSelectedGameRuntime().api.sendDirective({ playerSlot: myPlayerSlot, directive });
}
export const useGameStore = create<GameState>()(
  devtools(
    (set, get) => ({
      gameView: null,
      currentPrompt: null,
      protocolError: null,
      isGameActive: false,
      activeEngine: null,
      debugInfo: "",
      fatalError: null,
      engineCrash: null,
      ironsmithDeckError: null,
      isPrefetchingCards: false,
      cardPrefetchProgress: null,
      isRenderingCards: false,
      deferredQueue: [],
      isFlashing: false,
      isWaitingForResponse: false,
      seatAddressedStates: false,
      relinquishedPriority: false,
      recording: { type: "off" },
      repeatVote: null,
      gameConfig: null,
      gauntletId: null,
      selfConceded: false,
      isMultiplayer: false,
      isHost: false,
      myPlayerSlot: null,
      gameDecks: {},
      hiddenPlaymats: new Set<string>(),
      togglePlaymatHidden: (playerId) =>
        set((state) => {
          const next = new Set(state.hiddenPlaymats);
          if (next.has(playerId)) next.delete(playerId);
          else next.add(playerId);
          return { hiddenPlaymats: next };
        }),
      ignoredCardIds: new Set<string>(),
      toggleCardIgnored: (cardId) =>
        set((state) => {
          const next = new Set(state.ignoredCardIds);
          if (next.has(cardId)) next.delete(cardId);
          else next.add(cardId);
          return { ignoredCardIds: next };
        }),
      updateGameView: (view) => set({ gameView: view }),
      setGameConfig: (config) => set({ gameConfig: config }),
      dismissIronsmithDeckError: () => set({ ironsmithDeckError: null }),
      startGame: async (
        deck,
        formatId,
        commanderName,
        opponentDecks,
        engine,
        gauntletId,
        recovery,
      ) => {
        if (gameEndInFlight) {
          const generation = gameLaunchGeneration;
          gameLaunchWaiting += 1;
          try {
            if (!(await waitForGameEnd()) || generation !== gameLaunchGeneration) {
              return false;
            }
          } finally {
            gameLaunchWaiting -= 1;
          }
        }
        if (get().isGameActive) return false;
        if (gameLaunchInFlight !== null) {
          toast.info(`The previous game is still closing. Try again in a moment.`);
          return false;
        }
        toast.dismiss(FORGE_COMPILE_RECOVERY_TOAST);
        const launchGeneration = ++gameLaunchGeneration;
        gameLaunchInFlight = launchGeneration;
        set({ gauntletId: gauntletId ?? null });
        noteOfflineResumeEvent("offline_start_requested");
        try {
          await initializeGame({
            deck,
            opponentDecks,
            formatId,
            commanderName,
            engine,
            recovery,
            set,
            get,
            isLaunchCurrent: () => launchGeneration === gameLaunchGeneration,
          });
          noteOfflineResumeEvent("offline_start_acknowledged");
          return true;
        } catch (e) {
          if (e instanceof GameLaunchCancelledError) {
            noteOfflineResumeEvent("offline_start_failed", undefined, "cancelled");
            return false;
          }
          const failureReason = classifyOfflineStartupFailure(e);
          noteOfflineResumeEvent("offline_start_failed", undefined, failureReason);
          setErrorReportingEngine(null);
          set({
            isGameActive: false,
            activeEngine: null,
            gauntletId: null,
            debugInfo: `Start failed: ${e}`,
            isPrefetchingCards: false,
          });
          console.error("[store] Failed to start game:", e);
          if (e instanceof IronsmithUnsupportedDeckError) {
            set({ ironsmithDeckError: e.issues });
          } else if (
            failureReason === "wasm_compile_error" &&
            engine === "Forge" &&
            !recovery &&
            getPlatform().type === "web"
          ) {
            toast.error("The browser could not compile the Forge engine.", {
              id: FORGE_COMPILE_RECOVERY_TOAST,
              description: "Reload Manabrew and try again. Your saved games and decks are kept.",
              duration: Infinity,
              action: {
                label: "Reload Manabrew",
                onClick: () => {
                  if (
                    launchGeneration !== gameLaunchGeneration ||
                    gameLaunchInFlight !== null ||
                    gameLaunchWaiting > 0 ||
                    gameEndInFlight ||
                    get().isGameActive ||
                    peekActiveGameSession() ||
                    (gauntletId
                      ? window.location.pathname !== `/gauntlet/${gauntletId}`
                      : window.location.pathname !== ROUTES.PLAY &&
                        window.location.pathname !== ROUTES.PLAY_OFFLINE_CONSTRUCTED)
                  )
                    return;
                  window.location.reload();
                },
              },
              cancel: { label: "Dismiss", onClick: () => {} },
            });
          } else {
            toast.error(e instanceof Error ? e.message : `Failed to start game`);
          }
          return false;
        } finally {
          if (gameLaunchInFlight === launchGeneration) gameLaunchInFlight = null;
        }
      },
      startManualTabletopGame: async (deck, formatId, commanderName) => {
        if (gameEndInFlight) {
          const generation = gameLaunchGeneration;
          gameLaunchWaiting += 1;
          try {
            if (!(await waitForGameEnd()) || generation !== gameLaunchGeneration) return;
          } finally {
            gameLaunchWaiting -= 1;
          }
        }
        if (get().isGameActive || gameLaunchInFlight !== null) return;
        selectGameRuntime("manual-tabletop");
        const started = await get().startGame(
          deck,
          formatId ?? deck.format ?? "standard",
          commanderName,
        );
        if (!started) return;
        const runtime = getSelectedGameRuntime();
        if (!isManualTabletopApi(runtime)) return;
        const gameView = runtime.api.getGameView();
        if (!gameView) return;
        await runtime.api.applyManualAction({
          type: "replaceState",
          ...seedManualDeck(gameView, deck),
        });
        const prompt = await runtime.api.getPrompt();
        if (prompt) {
          applyPrompt(prompt as Prompt, "Manual", set, get);
        }
      },
      startManualRoomHost: async (localPlayerSlot: string) => {
        if (gameEndInFlight) {
          toast.info("Start a manual table after the previous game has closed.");
          return;
        }
        if (!get().isGameActive) {
          toast.info("Start a manual table before hosting a room.");
          return;
        }
        const runtime = getSelectedGameRuntime();
        if (!isManualTabletopApi(runtime)) {
          throw new Error("Manual room host requires the manual tabletop runtime.");
        }
        const roomHost = new BroadcastRoomHost({
          localPlayerSlot,
          mode: "authoritative-host",
          seats: [
            {
              kind: "local-human",
              playerSlot: localPlayerSlot,
              displayName: "You",
            },
          ],
        });
        startManualRoomSync({ roomHost, api: runtime.api });
        const gameView = runtime.api.getGameView();
        if (gameView) {
          await roomHost.broadcastManualState(gameView);
        }
        set({
          isMultiplayer: true,
          activeEngine: null,
          isHost: true,
          myPlayerSlot: localPlayerSlot,
          debugInfo: "Manual room host started.",
        });
      },
      startManualRoomClient: async (localPlayerSlot: string, initialGameView?: ClientGameView) => {
        if (gameEndInFlight) {
          const generation = gameLaunchGeneration;
          gameLaunchWaiting += 1;
          try {
            if (!(await waitForGameEnd()) || generation !== gameLaunchGeneration) return;
          } finally {
            gameLaunchWaiting -= 1;
          }
        }
        if (get().isGameActive || gameLaunchInFlight !== null) return;
        selectGameRuntime("manual-tabletop");
        const runtime = getSelectedGameRuntime();
        if (!isManualTabletopApi(runtime)) {
          throw new Error("Manual room client requires the manual tabletop runtime.");
        }
        const roomHost = new BroadcastRoomHost({
          localPlayerSlot,
          mode: "relay-client",
          seats: [
            {
              kind: "local-human",
              playerSlot: localPlayerSlot,
              displayName: "You",
            },
          ],
        });
        startManualRoomSync({ roomHost, api: runtime.api });
        if (initialGameView) {
          await runtime.api.applyManualAction({
            type: "replaceState",
            gameView: initialGameView,
          });
          const prompt = await runtime.api.getPrompt();
          if (prompt) {
            applyPrompt(prompt as Prompt, "Manual", set, get);
          }
        }
        set({
          isGameActive: true,
          activeEngine: null,
          isMultiplayer: true,
          isHost: false,
          myPlayerSlot: localPlayerSlot,
          debugInfo: "Manual room client connected. Waiting for table state...",
        });
      },
      stopManualRoomSync: () => {
        stopActiveManualRoomSync();
      },
      startMultiplayerGame: async (
        playerNames,
        decks,
        commanderNames,
        enginePlayerIndex,
        localIsHost,
        startingLife,
        engine,
        format,
        hostPlayerSlot,
        botPlayerSlots,
      ) => {
        if (gameEndInFlight) {
          const generation = gameLaunchGeneration;
          gameLaunchWaiting += 1;
          try {
            if (!(await waitForGameEnd()) || generation !== gameLaunchGeneration) {
              return false;
            }
          } finally {
            gameLaunchWaiting -= 1;
          }
        }
        // Guard against re-entry — a second start while one is already in
        // flight would tear down the first session's response channels in
        // the engine (game_manager.rs sees a takeover and drops the txs),
        // causing every recv_action in game 1 to return Concede and any
        // user clicks made between the two starts to queue in game 2's
        // channel where they'll be misrouted by `await_display_ack`.
        if (get().isGameActive || gameLaunchInFlight !== null) {
          console.warn(
            "[store] startMultiplayerGame called while a game is already active — ignoring duplicate.",
          );
          return false;
        }
        const launchGeneration = ++gameLaunchGeneration;
        gameLaunchInFlight = launchGeneration;
        const gameDecks: Record<string, Deck> = {};
        decks.forEach((d, i) => {
          gameDecks[`player-${i}`] = d;
        });
        const server = useServerStore.getState();
        const session = peekActiveGameSession();
        const gauntletId =
          session?.roomId === server.currentRoom?.room_id && session?.gameId === server.gameId
            ? (session?.gauntletId ?? null)
            : null;
        set({ gauntletId });
        if (server.currentRoom) {
          armActiveGameSession({
            roomId: server.currentRoom.room_id,
            gameId: server.gameId,
            gauntletId: gauntletId ?? undefined,
            isHost: localIsHost,
            username: server.username ?? "",
            reconnectTimeoutS: server.currentRoom.reconnect_timeout_s,
          });
        }
        try {
          set({
            isGameActive: true,
            activeEngine: engine ?? server.currentRoom?.engine ?? null,
            isMultiplayer: true,
            isHost: localIsHost,
            myPlayerSlot: `player-${enginePlayerIndex}`,
            ironsmithDeckError: null,
            engineCrash: null,
            gameView: null,
            currentPrompt: null,
            protocolError: null,
            deferredQueue: [],
            isFlashing: false,
            isWaitingForResponse: false,
            seatAddressedStates: false,
            relinquishedPriority: false,
            recording: { type: "off" },
            repeatVote: null,
            selfConceded: false,
            debugInfo: "Starting multiplayer game...",
            isPrefetchingCards: true,
            cardPrefetchProgress: null,
            isRenderingCards: false,
            gameDecks,
          });
          const limited = useMultiplayerLimitedStore.getState();
          if (limited.matchReturn && limited.matchReturn.roomId === server.currentRoom?.room_id) {
            useMultiplayerLimitedStore.setState({
              matchReturn: { ...limited.matchReturn, started: true },
            });
          }
          const runtime =
            engine === "Ironsmith" ? selectGameRuntime("ironsmith") : resetSelectedGameRuntime();
          set({ debugInfo: "Starting engine..." });
          const serverState = useServerStore.getState();
          const engineLabel = roomEngineLabel(
            engine,
            localIsHost || serverState.hostingForgeRoom,
            getPlatform().type,
            !!serverState.currentRoom?.hosted && !!serverState.currentRoom?.official,
          );
          beginGame(engineLabel);
          setErrorReportingEngine(engineLabel);
          await runtime.api.startMultiplayerGame({
            playerNames,
            decks,
            commanderNames,
            enginePlayerIndex,
            localIsHost,
            startingLife,
            engine,
            format,
            hostPlayerSlot,
            botPlayerSlots,
          });
          if (launchGeneration !== gameLaunchGeneration) {
            await runtime.api.endGame();
            return false;
          }
          set({ debugInfo: "Multiplayer game started." });
          return true;
        } catch (e) {
          if (launchGeneration !== gameLaunchGeneration) return false;
          setErrorReportingEngine(null);
          set({
            isGameActive: false,
            activeEngine: null,
            isMultiplayer: false,
            isHost: false,
            myPlayerSlot: null,
            debugInfo: `Multiplayer start failed: ${e}`,
            isPrefetchingCards: false,
            gameDecks: {},
          });
          clearActiveGameSession();
          console.error("[store] Failed to start multiplayer game:", e);
          if (e instanceof IronsmithUnsupportedDeckError) {
            set({ ironsmithDeckError: e.issues });
          } else {
            toast.error(e instanceof Error ? e.message : `Failed to start multiplayer game`);
          }
          return false;
        } finally {
          if (gameLaunchInFlight === launchGeneration) gameLaunchInFlight = null;
        }
      },
      respond: async (output) => {
        if (get().isMultiplayer && useServerStore.getState().reconnect.phase !== "idle") {
          console.warn(`[store] respond(${output.type}) ignored — reconnecting`);
          return;
        }
        const promptType = get().currentPrompt?.input.type;
        if (!promptType) {
          console.warn("[store] respond() called with no active prompt");
          return;
        }
        const action = { type: promptType, output } as PromptOutput;
        // Single-prompt invariant: the engine sends exactly one prompt
        // at a time per agent and expects exactly one response. If a
        // response is already in flight, drop the duplicate — the modal
        // stays mounted briefly between ack send and the next prompt's
        // arrival (especially with multiplayer relay latency), so a
        // rapid second click would otherwise queue a stale action that
        // gets misrouted by the next recv on the engine side.
        if (get().isWaitingForResponse) {
          console.warn(`[store] respond(${output.type}) ignored — already waiting for a response`);
          return;
        }
        // A pass / empty combat declaration relinquishes priority: reflect
        // "waiting for others" optimistically, before the engine state lags in.
        const relinquishedPriority =
          output.type === "pass" ||
          ((output.type === "declareAttackers" || output.type === "declareBlockers") &&
            output.assignments.length === 0);
        try {
          noteAnswerSent();
          set({
            protocolError: null,
            isWaitingForResponse: true,
            relinquishedPriority,
            debugInfo: `Responding: ${output.type}`,
          });
          const { myPlayerSlot } = get();
          const promptId = Number(get().currentPrompt?.promptId ?? 0);
          const runtime = getSelectedGameRuntime();
          await runtime.api.respond({ action, playerSlot: myPlayerSlot, promptId });
        } catch (e) {
          set({
            isWaitingForResponse: false,
            relinquishedPriority: false,
            debugInfo: `Respond error: ${e}`,
          });
          console.error("Failed to respond:", e);
        }
      },
      concede: async () => {
        const runtime = getSelectedGameRuntime();
        if (runtime.capabilities.concedeBehavior === "end-session") {
          await get().endGame();
          return;
        }
        const { myPlayerSlot } = get();
        if (!myPlayerSlot) throw new Error("No local player is available to concede.");
        try {
          await runtime.api.sendDirective({
            playerSlot: myPlayerSlot,
            directive: { type: "concede" },
          });
          set({ selfConceded: true, currentPrompt: null, isWaitingForResponse: false });
        } catch (e) {
          console.warn("[store] concede directive failed:", e);
          throw e;
        }
      },
      endGame: async () => {
        if (gameEndInFlight) return gameEndInFlight;
        gameLaunchGeneration += 1;
        const activeSession = peekActiveGameSession();
        const runtime = getSelectedGameRuntime();
        const wasMultiplayer = get().isMultiplayer;
        if (!wasMultiplayer && (get().isGameActive || gameLaunchInFlight !== null)) {
          noteOfflineResumeEvent(
            "offline_end_requested",
            undefined,
            gameLaunchInFlight !== null ? "launch_pending" : "active_game",
          );
        }
        const offlineGameId = currentOfflineGameId();
        // Publish the barrier before synchronous detach, including reentrant
        // store subscribers. Do not defer the detach to a later microtask.
        let finish!: () => void;
        let fail!: (error: unknown) => void;
        const closing = new Promise<void>((resolve, reject) => {
          finish = resolve;
          fail = reject;
        });
        gameEndInFlight = closing;
        void (async () => {
          clearActiveGameSession();
          if (peekGauntletMatch() && !get().gameView?.gameOver) {
            // The local marker is removed synchronously. Its IndexedDB mirror
            // is serialized with subsequent Limited writes, not engine starts.
            void clearGauntletMatch().catch((error) =>
              console.warn("Could not clear previous gauntlet match:", error),
            );
          }
          // Before the state is cleared: how the engine performed. A game the
          // relay knows about is reported to it; anything else goes to the hub.
          // Never throws, never blocks the teardown.
          reportEngineStats({
            multiplayer: wasMultiplayer,
            seats: Object.keys(get().gameDecks).length || 2,
            format: get().gameConfig?.formatId ?? null,
            endReason: get().engineCrash ? "error" : get().gameView?.gameOver ? "gameOver" : "left",
            gameId: engineReportGameId(
              wasMultiplayer && !activeSession?.relayHost,
              useServerStore.getState().gameId,
              offlineGameId,
            ),
            send: wasMultiplayer
              ? async (stats, gameId) => {
                  await getPlatform().server?.reportEngineStats(stats, gameId);
                }
              : undefined,
          });
          if (!wasMultiplayer) {
            const state = get();
            const seats = offlineSeats(state.gameView);
            reportOfflineGame({
              gameOver:
                (state.gameView?.gameOver ?? false) ||
                state.currentPrompt?.input.type === "gameOver",
              winner:
                seats.find((seat) => seat.seatId === state.gameView?.winnerId)?.username ?? null,
              seats,
              engineError: state.engineCrash,
            });
            clearLocalGame();
          }
          setErrorReportingEngine(null);
          set({
            isGameActive: false,
            activeEngine: null,
            gauntletId: null,
            gameView: null,
            currentPrompt: null,
            protocolError: null,
            deferredQueue: [],
            isFlashing: false,
            isWaitingForResponse: false,
            seatAddressedStates: false,
            relinquishedPriority: false,
            recording: { type: "off" },
            repeatVote: null,
            selfConceded: false,
            engineCrash: null,
            isMultiplayer: false,
            isHost: false,
            myPlayerSlot: null,
            gameDecks: {},
            hiddenPlaymats: new Set<string>(),
            ignoredCardIds: new Set<string>(),
          });
          stopActiveManualRoomSync();
          resetSelectedGameRuntime();
          const withTimeout = <T>(
            promise: Promise<T>,
            label: string,
            timeoutMs = 2000,
          ): Promise<T | void> => {
            let clearTimer: () => void = () => undefined;
            const timeout = new Promise<void>((resolve) => {
              const timer = setTimeout(() => {
                console.warn(`${label} timed out after ${timeoutMs}ms`);
                resolve();
              }, timeoutMs);
              clearTimer = () => clearTimeout(timer);
            });
            return Promise.race([promise, timeout]).finally(clearTimer);
          };
          // Invoke the runtime before any network wait, so its synchronous
          // detach cannot run after an unrelated same-tick state writer.
          const runtimeEnd = withTimeout(runtime.api.endGame(), "runtime.endGame()", 4000).catch(
            (e) => console.warn("runtime.endGame() failed:", e),
          );
          if (wasMultiplayer && !useMultiplayerLimitedStore.getState().matchReturn) {
            try {
              await withTimeout(useServerStore.getState().leaveRoom(), "leaveRoom()");
            } catch (e) {
              console.warn("Failed to leave multiplayer room after game end:", e);
            }
          }
          // IGameApi.endGame detaches synchronously; only old bookkeeping
          // may remain pending after the deadline.
          await runtimeEnd;
          if (activeSession?.relayHost) {
            // The native relay stop is submitted before this barrier opens.
            // Tauri serializes reuse of that relay independently of game starts.
            void stopLocalHostedAiRelay().catch((e) =>
              console.warn("stopLocalHostedAiRelay() failed:", e),
            );
          }
        })().then(
          () => {
            gameEndInFlight = null;
            finish();
          },
          (error) => {
            gameEndInFlight = null;
            fail(error);
          },
        );
        return closing;
      },
      setMultiplayerState: (isMultiplayer, isHost, myPlayerSlot) => {
        set({
          isMultiplayer,
          isHost,
          myPlayerSlot,
          activeEngine: isMultiplayer
            ? (useServerStore.getState().currentRoom?.engine ?? null)
            : null,
        });
      },
      requestRestore: async (checkpointId) => {
        const { myPlayerSlot } = get();
        if (!myPlayerSlot) throw new Error("No local player is available to request a restore.");
        await getSelectedGameRuntime().api.sendDirective({
          playerSlot: myPlayerSlot,
          directive: { type: "requestRestore", checkpointId },
        });
      },
      startRecording: () => sendRepeatDirective({ type: "startRecording" }),
      stopRecording: () => sendRepeatDirective({ type: "stopRecording" }),
      requestRepeat: (iterations) => sendRepeatDirective({ type: "requestRepeat", iterations }),
      voteRepeat: (voteId, accept) => sendRepeatDirective({ type: "repeatVote", voteId, accept }),
      voteRestore: async (voteId, accept) => {
        const { myPlayerSlot } = get();
        if (!myPlayerSlot) throw new Error("No local player is available to vote.");
        await getSelectedGameRuntime().api.sendDirective({
          playerSlot: myPlayerSlot,
          directive: { type: "restoreVote", voteId, accept },
        });
      },
    }),
    { name: "game", enabled: import.meta.env.DEV },
  ),
);
// Dev-only seam for the UI e2e suite (tests/e2e-ui): the tests need the LIVE
// store instance, and a dynamic `import("/src/stores/useGameStore.ts")` from
// the page context duplicates the module once vite's HMR stamps the module
// graph with `?t=` query params. Never present in production builds.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (
    window as unknown as {
      __gameStore?: typeof useGameStore;
    }
  ).__gameStore = useGameStore;
}
