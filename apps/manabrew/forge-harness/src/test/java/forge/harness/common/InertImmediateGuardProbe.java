package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.ability.AbilityKey;
import forge.game.card.Card;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.trigger.Trigger;
import forge.game.trigger.TriggerHandler;
import forge.game.trigger.TriggerType;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class InertImmediateGuardProbe {
    private static Game game() {
        Game.setRunawayTriggersPerTurnCap(5000);
        Game.setRunawayCardsPerTurnCap(1000);
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < 4; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setRenderAbilityText(false);
        Game game = new Game(players, rules, new Match(rules, players, "InertImmediateGuardProbe"));
        game.setAge(GameStage.Play);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1, game.getPlayers().get(0));
        game.getPhaseHandler().onStackResolved();
        game.getTriggerHandler().clearWaitingTriggers();
        game.getStack().clearSimultaneousStack();
        game.recordTriggerFired(); // establish the current turn stamp before taking the baseline
        return game;
    }

    private static int counted(Game game) throws ReflectiveOperationException {
        Field field = Game.class.getDeclaredField("triggersFiredThisTurn");
        field.setAccessible(true);
        return field.getInt(game);
    }

    private static void enqueue(Game game, TriggerType type) {
        game.getTriggerHandler().runTrigger(type, AbilityKey.newMap(), true);
    }

    private static Card load(Game game, String name, ZoneType zone) {
        Player player = game.getPlayers().get(0);
        IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
        if (paper == null) {
            StaticData.instance().attemptToLoadCard(name);
            paper = FModel.getMagicDb().getCommonCards().getCard(name);
        }
        if (paper == null) throw new AssertionError(name + " unavailable");
        Card card = Card.fromPaperCard(paper, player);
        card.setGameTimestamp(game.getNextTimestamp());
        player.getZone(zone).add(card);
        return card;
    }

    private static Trigger immediate(Game game) {
        Player player = game.getPlayers().get(0);
        Card host = load(game, "Forest", ZoneType.Battlefield);
        SpellAbility ability = new SpellAbility.EmptySa(host);
        ability.setActivatingPlayer(player);
        Trigger trigger = TriggerHandler.parseTrigger(Map.of("Mode", "Immediate", "TriggerDescription", "Probe"), host, false, null);
        trigger.setSpawningAbility(ability);
        // With no Execute parameter Forge creates its own EmptySa; do not install
        // an EmptySa as an overriding ability, because it is not cloneable.
        return trigger;
    }

    private static void require(boolean condition, String detail) {
        if (!condition) throw new AssertionError(detail);
    }

    private static void inert() throws ReflectiveOperationException {
        Game game = game();
        int before = counted(game);
        Game.setRunawayTriggersPerTurnCap(before + 2);
        for (int i = 0; i < 6000; i++) enqueue(game, TriggerType.Immediate);
        require(game.getTriggerHandler().getWaitingTriggerCount() == 6000, "events must survive enqueue");
        require(!game.getTriggerHandler().runWaitingTriggers(), "inert batch must not change statics");
        require(counted(game) == before && !game.isGameOver(), "inert batch spent guard budget");
        require(game.getTriggerHandler().getWaitingTriggerCount() == 0, "queue not drained");
        require(!game.getStack().hasSimultaneousStackEntries(), "unexpected stack entry");
    }

    private static void lateDelayed() throws ReflectiveOperationException {
        Game game = game();
        Trigger trigger = immediate(game);
        int before = counted(game);
        enqueue(game, TriggerType.Immediate);
        game.getTriggerHandler().registerDelayedTrigger(trigger);
        game.getTriggerHandler().runWaitingTriggers();
        require(game.getStack().hasSimultaneousStackEntries(), "late registered reflexive trigger lost");
        require(counted(game) == before + 1, "eligible event not counted");
        game.getStack().clearSimultaneousStack();
        enqueue(game, TriggerType.Immediate);
        game.getTriggerHandler().runWaitingTriggers();
        require(!game.getStack().hasSimultaneousStackEntries(), "delayed trigger repeated");
        require(counted(game) == before + 1, "inert event after delayed trigger counted");
    }

    private static void collected() throws ReflectiveOperationException {
        Game game = game();
        Trigger trigger = immediate(game);
        TriggerHandler handler = game.getTriggerHandler();
        require(handler.registerOneTrigger(trigger), "failed to register fixture");
        enqueue(game, TriggerType.Immediate);
        handler.collectTriggerForWaiting();
        handler.clearActiveTriggers(trigger.getHostCard(), null);
        int before = counted(game);
        handler.runWaitingTriggers();
        require(game.getStack().hasSimultaneousStackEntries(), "collected event-time trigger lost");
        require(counted(game) == before + 1, "collected event not counted");
    }

    private static void guard(boolean immediateMode) throws ReflectiveOperationException {
        Game game = game();
        int before = counted(game);
        Game.setRunawayTriggersPerTurnCap(before + 2);
        boolean hit = false;
        try {
            for (int i = 0; i < 3; i++) {
                if (immediateMode) game.getTriggerHandler().registerDelayedTrigger(immediate(game));
                enqueue(game, immediateMode ? TriggerType.Immediate : TriggerType.SpellCast);
                game.getTriggerHandler().runWaitingTriggers();
                game.getStack().clearSimultaneousStack();
            }
        } catch (Game.RunawayGameException error) {
            hit = true;
        }
        require(hit && game.isGameOver(), "existing guard must still end an over-budget game");
    }

    // Real mandatory Magic loop: each Polyraptor copy takes damage from
    // Marauding Raptor, and creates another copy. No player action is needed.
    private static void mandatoryCardLoop() throws ReflectiveOperationException {
        Game game = game();
        Player player = game.getPlayers().get(0);
        load(game, "Marauding Raptor", ZoneType.Battlefield);
        Card polyraptor = load(game, "Polyraptor", ZoneType.Hand);
        game.getTriggerHandler().resetActiveTriggers();
        game.getAction().checkStaticAbilities();
        game.copyLastState();
        Game.setRunawayTriggersPerTurnCap(counted(game) + 80);
        boolean hit = false;
        int resolved = 0;
        try {
            game.getStack().freezeStack(null);
            game.getAction().moveToPlay(polyraptor, null, AbilityKey.newMap());
            game.getStack().unfreezeStack();
            for (; resolved < 100 && !game.isGameOver(); resolved++) {
                do {
                    game.getAction().checkStateEffects(false);
                    if (game.isGameOver()) break;
                } while (game.getStack().addAllTriggeredAbilitiesToStack());
                if (game.isGameOver() || game.getStack().isEmpty()) break;
                game.getStack().resolveStack();
            }
        } catch (Game.RunawayGameException error) {
            hit = true;
        }
        long copies = player.getCardsIn(ZoneType.Battlefield).stream()
                .filter(c -> c.isToken() && c.getName().equals("Polyraptor")).count();
        require(resolved >= 4 && copies >= 2, "mandatory card loop did not actually recur: " + resolved + "/" + copies);
        require(hit && game.isGameOver(), "real mandatory card loop escaped the existing guard");
        System.out.println("MANDATORY_CARD_LOOP_GUARD resolved=" + resolved + " copies=" + copies);
    }

    private static void tokenQueue(boolean collectedBefore, boolean nearCapacity) throws ReflectiveOperationException {
        Game game = game();
        Player player = game.getPlayers().get(0);
        Card host = load(game, "The Unbeatable Squirrel Girl", ZoneType.Battlefield);
        SpellAbility ability = host.getSpellAbilities().stream().filter(sa ->
                sa.getApi() == forge.game.ability.ApiType.Token && sa.hasParam("TokenAmount"))
                .findFirst().orElseThrow();
        ability.setActivatingPlayer(player);
        TriggerHandler handler = game.getTriggerHandler();
        handler.resetActiveTriggers();
        game.getAction().checkStaticAbilities();
        game.copyLastState();
        handler.clearWaitingTriggers();
        game.getStack().clearSimultaneousStack();
        game.getStack().freezeStack(null);
        Trigger trigger = immediate(game);
        if (collectedBefore) require(handler.registerOneTrigger(trigger), "active Immediate registration");
        if (nearCapacity) {
            for (int i=0;i<9998;i++) enqueue(game, TriggerType.Immediate);
            require(handler.getWaitingTriggerCount()==9998, "queue threshold fixture");
        }
        int before = counted(game);
        new forge.game.ability.effects.TokenEffect().resolve(ability);
        require(player.getCardsIn(ZoneType.Battlefield).stream().filter(Card::isToken).count()==1,
                "actual token resolution");
        int queued=handler.getWaitingTriggerCount();
        require(queued == (nearCapacity ? 9999 : 11), "token queue count changed");
        if (collectedBefore) {
            handler.collectTriggerForWaiting();
            handler.clearActiveTriggers(trigger.getHostCard(), null);
        } else handler.registerDelayedTrigger(trigger);
        int drains=0;
        while (handler.getWaitingTriggerCount()>0 && drains<32) {
            handler.runWaitingTriggers();
            drains++;
        }
        require(game.getStack().hasSimultaneousStackEntries(), "eligible Immediate lost after token");
        require(handler.getWaitingTriggerCount()==0, "queue not drained");
        int cost=counted(game)-before;
        require(cost == (nearCapacity ? 2 : collectedBefore ? 18 : 6), "trigger budget changed");
        require(drains == 2, "queued trigger drain changed");
        game.getStack().clearSimultaneousStack();
        enqueue(game, TriggerType.Immediate);
        handler.runWaitingTriggers();
        require(!game.getStack().hasSimultaneousStackEntries(), "removed or one-shot Immediate repeated");
        require(counted(game)-before==cost, "inert post-drain event spent budget");
        game.getStack().unfreezeStack();
        require(!game.isGameOver(), "token queue fixture game over");
        System.out.println("ETB_QUEUE_WITNESS collected="+collectedBefore+" capacity="+nearCapacity
                +" queued="+queued+" counted="+cost+" drains="+drains);
    }

    public static void main(String[] args) throws ReflectiveOperationException {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        inert();
        lateDelayed();
        collected();
        guard(false);
        guard(true);
        Game.setRunawayTokensPerEffectCap(0);
        mandatoryCardLoop();
        tokenQueue(false,false);
        tokenQueue(true,false);
        tokenQueue(false,true);
        System.out.println("INERT_IMMEDIATE_GUARD_PROBE_PASS");
        System.exit(0);
    }
}
