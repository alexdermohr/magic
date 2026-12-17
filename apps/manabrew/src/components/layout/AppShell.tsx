import { toast } from "sonner";
import { refreshPersonalDecks } from "@/stores/useDeckStore";
import { useCallback, useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { isCollectionRecognitionAvailable, isFeatureEnabled } from "@/featureFlags";
import { useServerStore } from "@/stores/useServerStore";
import { useChatStore } from "@/stores/useChatStore";
import { useRoomInvites } from "@/hooks/useRoomInvites";
import { useMatchmakingWatcher } from "@/hooks/useMatchmakingWatcher";
import { useGameStore } from "@/stores/useGameStore";
import { useClientAnalytics } from "@/hooks/useClientAnalytics";
import { cn } from "@/lib/utils";
import { useGameSessionResume } from "@/hooks/useGameSessionResume";
import { useForgeAutoResume } from "@/hooks/useForgeAutoResume";
import { useOfflineReleaseStatus } from "@/hooks/useOfflineReleaseStatus";
import { peekActiveGameSession } from "@/lib/activeGameSession";
import { useLimitedSessionRecovery } from "@/hooks/useLimitedSessionRecovery";
import { useKeybindings } from "@/hooks/useKeybindings";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcutsDialog";
import { Button } from "@/components/ui/button";
import { ScryfallSearchHelpContext } from "@/components/editor/scryfallSearchHelpContext";
import { RoomInviteOverlay } from "@/components/lobby/RoomInviteOverlay";
import { IronsmithUnsupportedDeckModal } from "@/components/IronsmithUnsupportedDeckModal";
import { GuestNameConflictModal } from "@/components/GuestNameConflictModal";
import { useAuthStore } from "@/stores/useAuthStore";
import { BreweryBackdrop } from "@/components/BreweryBackdrop";
import { TermsNotice } from "@/components/TermsNotice";
import { StatusBanner } from "./StatusBanner";
import { TopBar } from "./TopBar";
import { TopBarOverrideContext, type TopBarOverride } from "./TopBarOverride";
import { getTopBarNav, isNavDestinationActive } from "./navDestinations";
import { useStatusBanner } from "@/hooks/useStatusBanner";
import { useDesktopUpdater } from "@/hooks/useDesktopUpdater";
import { useEngineHostCloseGuard } from "@/hooks/useEngineHostCloseGuard";
import { useLocalDeckAccountSync } from "@/hooks/useLocalDeckAccountSync";
import { useDeckBracketWarmup } from "@/hooks/useDeckBracketWarmup";
import { useSoundPreferencesRuntime } from "@/hooks/useSoundPreferencesRuntime";
import { ROUTES } from "@/lib/constants";
import { flushPublishedDeckPlayReports } from "@/lib/deckPlayEvidence";
import { flushEngineStatsReports } from "@/lib/engineStatsReport";
import { flushOfflinePlayRecords } from "@/lib/offlinePlayRecord";
import {
  beginOfflineResumeDiagnostics,
  noteOfflineResumeEvent,
} from "@/lib/offlineResumeDiagnostics";

export function AppShell() {
  const accountsEnabled = isFeatureEnabled("accounts");
  const signedIn = useAuthStore((state) => state.status === "signedIn");
  const deckHubEnabled = isFeatureEnabled("deckHub");
  const [helpDialog, setHelpDialog] = useState<"shortcuts" | "scryfall" | null>(null);
  const openScryfallHelp = useCallback(() => setHelpDialog("scryfall"), []);
  const [topBarOverride, setTopBarOverride] = useState<TopBarOverride | null>(null);
  const setupListeners = useServerStore((s) => s.setupListeners);
  const location = useLocation();
  const navigate = useNavigate();
  const isGameActive = useGameStore((s) => s.isGameActive);
  const pathname =
    location.pathname.length > 1 ? location.pathname.replace(/\/+$/, "") : location.pathname;
  // The board renders under /play; a live game on any other route must keep
  // the nav chrome, or there is no way back to the table.
  const isGameRoute =
    pathname.startsWith(ROUTES.GAME) || (isGameActive && pathname.startsWith(ROUTES.PLAY));
  const isCompanionRoute = pathname.startsWith(ROUTES.COMPANION);
  const isLimitedTableRoute =
    pathname.startsWith(ROUTES.DRAFT) ||
    pathname.startsWith(ROUTES.SEALED) ||
    pathname.startsWith(ROUTES.WINSTON) ||
    pathname.startsWith(ROUTES.GAUNTLET);
  const isImmersiveRoute = isGameRoute || isCompanionRoute || isLimitedTableRoute;
  const isPlayHome = pathname === ROUTES.PLAY;
  const scannerOpen =
    pathname === ROUTES.MY_COLLECTION &&
    new URLSearchParams(location.search).get("tab") === "scan" &&
    isCollectionRecognitionAvailable();
  const usesSubtleBackdrop =
    pathname.startsWith(ROUTES.SEARCH) ||
    pathname.startsWith(ROUTES.DECK_EDITOR) ||
    pathname.startsWith(ROUTES.MY_COLLECTION) ||
    pathname.startsWith(ROUTES.HUB) ||
    pathname.startsWith(ROUTES.DESIGN_SYSTEM) ||
    pathname === "/play/shared" ||
    pathname === "/card-mock";
  const activeTopBarOverride =
    topBarOverride?.locationKey === location.key &&
    topBarOverride.pathname === location.pathname &&
    topBarOverride.search === location.search
      ? topBarOverride
      : undefined;
  const hideNavChrome = isGameRoute || activeTopBarOverride?.hidden;

  // Durable, local-only lifecycle evidence: a new WebKit process must not
  // masquerade as a resumed engine. No game data is persisted by this logger.
  useEffect(() => {
    const stop = beginOfflineResumeDiagnostics();
    const unsubscribe = useGameStore.subscribe((state, previous) => {
      if (!previous.isGameActive && state.isGameActive && !state.isMultiplayer) {
        noteOfflineResumeEvent("offline_game_started", true);
      } else if (previous.isGameActive && !state.isGameActive && !previous.isMultiplayer) {
        noteOfflineResumeEvent("offline_game_ended", false);
      }
    });
    return () => {
      unsubscribe();
      stop();
    };
  }, []);

  // Register Tauri event listeners at app level so they're always active.
  useEffect(() => {
    const cleanup = setupListeners();
    return cleanup;
  }, [setupListeners]);

  useEffect(() => useChatStore.getState().setupListeners(), []);
  useRoomInvites();
  useMatchmakingWatcher();
  useClientAnalytics();

  useEffect(() => {
    if (accountsEnabled) void useAuthStore.getState().hydrate();
  }, [accountsEnabled]);

  useEffect(() => {
    if (!deckHubEnabled) return;
    const flush = () => void flushPublishedDeckPlayReports();
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [deckHubEnabled]);

  useEffect(() => {
    const flush = () => {
      void flushEngineStatsReports();
      void flushOfflinePlayRecords();
    };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  useLimitedSessionRecovery();
  useGameSessionResume();
  const forgeResume = useForgeAutoResume();
  const forgeResumeBlocking = forgeResume.phase === "checking" || forgeResume.phase === "restoring";
  useEffect(() => {
    if (
      pathname !== ROUTES.LOBBY ||
      isGameActive ||
      forgeResume.phase !== "idle" ||
      peekActiveGameSession() ||
      window.location.protocol === "tauri:"
    )
      return;
    let active = true;
    const available = () =>
      active && !useGameStore.getState().isGameActive && !peekActiveGameSession();
    const refresh = () => {
      if (!available()) return;
      void refreshPersonalDecks(available).catch(() => {
        if (available())
          toast.error("GitHub-Decks konnten nicht vollständig abgeglichen werden.", {
            id: "github-deck-sync",
            action: { label: "Erneut versuchen", onClick: refresh },
          });
      });
    };
    refresh();
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      window.removeEventListener("online", refresh);
    };
  }, [pathname, isGameActive, forgeResume.phase]);
  const offlineRelease = useOfflineReleaseStatus(location.key);
  const offlineUpdateAvailable = offlineRelease.installed && offlineRelease.available &&
    offlineRelease.installed !== offlineRelease.available;
  useStatusBanner();
  useDesktopUpdater();
  useEngineHostCloseGuard();
  useLocalDeckAccountSync();
  useDeckBracketWarmup(!isGameActive);
  useSoundPreferencesRuntime();

  function goToAdjacentPage(delta: number) {
    if (hideNavChrome || activeTopBarOverride?.navigationDisabled) return false;
    const destinations = getTopBarNav(signedIn);
    const current = destinations.findIndex(({ to }) => isNavDestinationActive(to, pathname));
    const next =
      current === -1
        ? delta > 0
          ? 0
          : destinations.length - 1
        : (current + delta + destinations.length) % destinations.length;
    navigate(destinations[next].to);
  }

  useKeybindings({
    "nav-prev-page": () => goToAdjacentPage(-1),
    "nav-next-page": () => goToAdjacentPage(1),
    "open-settings": () => {
      // Where the chrome is hidden (the board), leave the shortcut to the
      // view, which opens its own settings.
      if (hideNavChrome || activeTopBarOverride?.navigationDisabled) return false;
      navigate(ROUTES.SETTINGS);
    },
    "show-shortcuts": () => {
      if (scannerOpen) return false;
      setHelpDialog((current) => (current ? null : "shortcuts"));
    },
  });

  return (
    <TopBarOverrideContext.Provider value={setTopBarOverride}>
      <div className="h-[100dvh] overflow-hidden flex flex-col">
        <StatusBanner />
        {helpDialog && !scannerOpen && (
          <KeyboardShortcutsDialog
            scryfall={helpDialog === "scryfall"}
            onClose={() => setHelpDialog(null)}
          />
        )}
        <IronsmithUnsupportedDeckModal />
        {accountsEnabled && <GuestNameConflictModal />}
        <RoomInviteOverlay />
        {!hideNavChrome && <TopBar override={activeTopBarOverride} />}
        {isPlayHome && !isGameActive && forgeResume.phase === "idle" && !peekActiveGameSession() && offlineUpdateAvailable && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-4 py-2 text-sm" role="status">
            <span>Offline update available · {offlineRelease.installed} → {offlineRelease.available}</span>
            <Button asChild size="sm" variant="outline">
              <a href="/offline-setup.html?update=1&entry=play">Install update</a>
            </Button>
          </div>
        )}
        <main
          className={cn(
            "relative isolate flex-1 min-h-0 overflow-auto",
            !isImmersiveRoute &&
              "pb-[var(--safe-area-inset-bottom)] pl-[var(--safe-area-inset-left)] pr-[var(--safe-area-inset-right)]",
            isImmersiveRoute && "!p-0 !overflow-hidden",
          )}
        >
          {!isImmersiveRoute && (
            <BreweryBackdrop
              variant={isPlayHome ? "hero" : usesSubtleBackdrop ? "subtle" : "ambient"}
              className="-z-10"
            />
          )}
          {/* Play cancels in-flight launches on unmount, so keep the outlet stable here. */}
          <ScryfallSearchHelpContext.Provider value={openScryfallHelp}>
            <Outlet />
          </ScryfallSearchHelpContext.Provider>
        </main>
        {forgeResume.phase !== "idle" && (forgeResumeBlocking || !isGameActive) && (
          <div
            className={cn(
              "flex items-center justify-center bg-background text-foreground",
              forgeResumeBlocking
                ? "fixed inset-0 z-[90] px-6 py-8"
                : "shrink-0 border-t border-border px-4 py-3",
            )}
            role={forgeResumeBlocking ? "status" : "alert"}
            aria-live="polite"
          >
            <div className="w-full max-w-md space-y-5 text-center">
              <h1 className="text-xl font-semibold">
                {forgeResume.phase === "checking"
                  ? "Checking for your saved game…"
                  : forgeResume.phase === "restoring"
                    ? "Restoring your saved game…"
                    : forgeResume.phase === "different-release"
                      ? "Your saved game needs its original offline version"
                      : forgeResume.phase === "deferred"
                        ? "Saved game check skipped"
                        : "Your saved game could not be restored"}
              </h1>
              <p className="text-sm text-muted-foreground">
                {forgeResume.phase === "checking"
                  ? "Reading the private game checkpoint on this device."
                  : forgeResume.phase === "restoring"
                    ? "Replaying your moves and verifying the game state. This can take some time."
                    : forgeResume.phase === "different-release"
                      ? "The checkpoint is still stored, but the matching offline engine is not installed. Do not clear this site's data or remove the original offline cache."
                      : forgeResume.phase === "deferred"
                        ? "You can check for a saved game whenever you are ready. No checkpoint has been replaced."
                        : "The checkpoint has been kept. You can retry or use the main menu without replacing the saved game."}
              </p>
              {forgeResume.phase === "restoring" && forgeResume.progress && (
                <div className="space-y-2 text-sm text-muted-foreground">
                  {forgeResume.progress.verified === null ? (
                    <>
                      <p>{forgeResume.progress.total} saved decisions to replay</p>
                      <progress className="w-full" aria-label="Replay progress" />
                    </>
                  ) : (
                    <>
                      <p>
                        {forgeResume.progress.verified} of {forgeResume.progress.total} decisions verified
                        {forgeResume.progress.verified === forgeResume.progress.total
                          ? " — preparing the board…" : ""}
                      </p>
                      {forgeResume.progress.total > 0 && (
                        <progress className="w-full" aria-label="Verified replay decisions"
                          value={forgeResume.progress.verified} max={forgeResume.progress.total} />
                      )}
                    </>
                  )}
                </div>
              )}
              {forgeResumeBlocking && (
                <Button variant="outline" asChild>
                  <a href={ROUTES.PLAY + "?deferForgeRestore=1"}>Open main menu instead</a>
                </Button>
              )}
              {!forgeResumeBlocking && (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button variant="primary" onClick={forgeResume.retry}>
                    {forgeResume.phase === "deferred" ? "Check for saved game" : "Retry saved game"}
                  </Button>
                  <Button variant="outline" onClick={() => navigate(ROUTES.PLAY)}>
                    Open main menu
                  </Button>
                  <Button variant="outline" asChild>
                    <a href="/offline-setup.html?setup=1">Save checkpoint or start new</a>
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
        {!isImmersiveRoute && <TermsNotice />}
      </div>
    </TopBarOverrideContext.Provider>
  );
}
