package forge.harness.host;

import forge.StaticData;
import forge.ai.AiCache;
import forge.ai.ComputerUtilCombat;
import forge.ai.LobbyPlayerAi;
import forge.card.CardStateName;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameEntity;
import forge.game.GameObject;
import forge.game.GameLogEntryType;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.combat.Combat;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.spellability.SpellAbilityStackInstance;
import forge.game.trigger.Trigger;
import forge.game.trigger.WrappedAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.harness.common.CombatChoiceSpace;
import forge.harness.common.HeadlessGuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.Objects;
import java.util.Set;

public final class InteractiveSnapshotExtractorTest {
    private InteractiveSnapshotExtractorTest() {}

    public static void main(final String[] args) {
        assertFaceIndex(CardStateName.Backside, CardStateName.Original, 1);
        assertFaceIndex(null, CardStateName.Backside, 1);
        assertFaceIndex(CardStateName.Original, CardStateName.Backside, 0);
        assertFaceIndex(null, CardStateName.Original, 0);
        GuiBase.setInterface(new HeadlessGuiBase(args.length > 0 ? args[0] : "forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        manaPreviewDoesNotChangeSpellAbility();
        castCostsAreWhatForgeCharges();
        pendingEffectsAreShown();
        combatPreviewDoesNotUseAiCache();
        legacyRestoreClearsAiCache();
        for (boolean restorePriority : List.of(false, true)) {
            for (String response : List.of("Counterspell", "Mana Drain", "Deflecting Swat", "Lightning Bolt")) {
                stackRollback(response, restorePriority);
            }
            abilityStackRollback(false, restorePriority);
            abilityStackRollback(true, restorePriority);
        }
        successiveControllerRollback();
        chronicleHidesHiddenCards();
        possibleBlockersFollowTheRules();
        changedAbilitiesAreShown();
        System.out.println("PASS: 12 stack identity/target rollbacks and successive control rollback");
        System.out.println("PASS: public chronicle hides face-down, drawn and private cards and follows a rollback");
        System.out.println("PASS: possible blockers before an attack and changed abilities of permanents");
        System.out.println("PASS: cast costs with reductions and taxes, and pending effects of permanents");
        System.out.println("PASS: mana preview, Fog preview cache isolation, and legacy restore");
    }

    private static void assertFaceIndex(
            final CardStateName abilityState,
            final CardStateName sourceState,
            final int expected
    ) {
        final int actual = InteractiveSnapshotExtractor.stackFaceIndex(abilityState, sourceState);
        if (actual != expected) {
            throw new AssertionError("expected " + expected + " but got " + actual);
        }
    }

    private static void possibleBlockersFollowTheRules() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        final Player opponent = game.getPlayers().get(1);
        final Card mabel = addCard("Mabel, Heir to Cragflame", player, ZoneType.Battlefield);
        final Card drake = addCard("Wind Drake", player, ZoneType.Battlefield);
        final Card unblockable = addCard("Phantom Warrior", player, ZoneType.Battlefield);
        final Card mammoth = addCard("Thorn Mammoth", opponent, ZoneType.Battlefield);
        final Card gargaroth = addCard("Elder Gargaroth", opponent, ZoneType.Battlefield);
        final Card walker = addCard("Karn, Scion of Urza", opponent, ZoneType.Battlefield);
        addCard("Forest", opponent, ZoneType.Battlefield);
        addCard("Grizzly Bears", opponent, ZoneType.Battlefield).tap(false, null, null);
        mammoth.setSickness(true);
        assertEquals(true, mammoth.hasSickness());
        assertEquals(List.of(mammoth, gargaroth), possibleBlockers(mabel, List.of(opponent)));
        assertEquals(List.of(mammoth, gargaroth), possibleBlockers(mabel, List.of(walker, opponent)));
        assertEquals(List.of(gargaroth), possibleBlockers(drake, List.of(opponent)));
        assertEquals(List.of(), possibleBlockers(unblockable, List.of(opponent)));
        assertEquals(List.of(), possibleBlockers(mabel, List.of()));
        final Card menace = addCard("Boggart Brute", player, ZoneType.Battlefield);
        assertEquals(List.of(mammoth, gargaroth), possibleBlockers(menace, List.of(opponent)));
        gargaroth.tap(false, null, null);
        assertEquals(List.of(), possibleBlockers(menace, List.of(opponent)));
        assertEquals(List.of(mammoth), possibleBlockers(mabel, List.of(opponent)));
    }

    private static List<Card> possibleBlockers(final Card attacker, final List<GameEntity> defenders) {
        return CombatChoiceSpace.possibleBlockers(Map.of(attacker, defenders)).get(attacker);
    }

    private static void changedAbilitiesAreShown() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        final Card gargaroth = addCard("Elder Gargaroth", player, ZoneType.Battlefield);
        final Card forest = addCard("Forest", player, ZoneType.Battlefield);
        final String printed = InteractiveSnapshotExtractor.cardDto(game, gargaroth, true, player).text;
        assertEquals(null, InteractiveSnapshotExtractor.cardDto(game, gargaroth, true, player).abilityText);
        final Card lignify = addCard("Lignify", player, ZoneType.Battlefield);
        lignify.attachToEntity(gargaroth, null, true);
        final Card growth = addCard("Squirrel Nest", player, ZoneType.Battlefield);
        growth.attachToEntity(forest, null, true);
        game.getAction().checkStaticAbilities();
        final var changed = InteractiveSnapshotExtractor.cardDto(game, gargaroth, true, player);
        assertEquals("", changed.abilityText);
        assertEquals(printed, changed.text);
        assertEquals("0", changed.power);
        final String land = InteractiveSnapshotExtractor.cardDto(game, forest, true, player).abilityText;
        assertEquals("({T}: Add {G}.)\n{T}: Create a 1/1 green Squirrel creature token.", land);
        final Card tower = addCard("Reliquary Tower", player, ZoneType.Battlefield);
        addCard("Blood Moon", player, ZoneType.Battlefield);
        game.getAction().checkStaticAbilities();
        assertEquals("{T}: Add {R}.", InteractiveSnapshotExtractor.cardDto(game, tower, true, player).abilityText);
        final Card glissa = addCard("Glissa Sunslayer", player, ZoneType.Battlefield);
        addCard("Viridian Longbow", player, ZoneType.Battlefield).attachToEntity(glissa, null, true);
        game.getAction().checkStaticAbilities();
        final var armed = InteractiveSnapshotExtractor.cardDto(game, glissa, true, player);
        assertEquals(armed.text + "\n{T}: Glissa Sunslayer deals 1 damage to any target.", armed.abilityText);
        game.getAction().exileEffect(lignify);
        game.getAction().checkStaticAbilities();
        assertEquals(null, InteractiveSnapshotExtractor.cardDto(game, gargaroth, true, player).abilityText);
    }

    private static void manaPreviewDoesNotChangeSpellAbility() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        addCard("Sphere of Resistance", player, ZoneType.Battlefield);
        final Card spirit = addCard("Benevolent River Spirit", player, ZoneType.Hand);
        final SpellAbility ability = spirit.getFirstSpellAbility();
        for (int i = 0; i < 2; i++) {
            assertEquals("{6}{U}{U}", InteractiveSnapshotExtractor.cardDto(game, spirit, true, player).effectiveManaCost);
            assertEquals(null, ability.getMaxWaterbend());
            assertEquals(null, ability.getActivatingPlayer());
        }
        ability.setActivatingPlayer(player);
        assertEquals("{6}{U}{U}", InteractiveSnapshotExtractor.cardDto(game, spirit, true, player).effectiveManaCost);
        assertEquals(null, ability.getMaxWaterbend());
        assertEquals(player, ability.getActivatingPlayer());
    }

    private static void castCostsAreWhatForgeCharges() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        final Card hakbal = addCard("Hakbal of the Surging Soul", player, ZoneType.Command);
        hakbal.setCommander(true);
        player.addCommander(hakbal);
        final Card farseek = addCard("Farseek", player, ZoneType.Hand);
        final Card surge = addCard("Overwhelming Stampede", player, ZoneType.Hand);
        final Card evoked = addCard("Mulldrifter", player, ZoneType.Hand);
        final Card village = addCard("Deadly Dispute", player, ZoneType.Hand);
        assertEquals("{2}{G}{U}", castCost(hakbal));
        addCard("Stonybrook Banneret", player, ZoneType.Battlefield);
        assertEquals("{1}{G}{U}", castCost(hakbal).replace("{U}{G}", "{G}{U}"));
        assertEquals("{1}{G}", castCost(farseek));
        assertEquals("{3}{G}{G}", castCost(surge));
        assertEquals("{4}{U}", castCost(evoked));
        assertEquals("{1}{B}, Sacrifice an artifact or creature", castCost(village));
        assertEquals("{4}{U}", InteractiveSnapshotExtractor.cardDto(game, evoked, true, player).manaCost);
        addCard("Thalia, Guardian of Thraben", player, ZoneType.Battlefield);
        assertEquals("{2}{G}", castCost(farseek));
        player.incCommanderCast(hakbal);
        assertEquals("{3}{G}{U}", castCost(hakbal).replace("{U}{G}", "{G}{U}"));
        assertEquals(null, hakbal.getCastFrom());
    }

    private static String castCost(final Card card) {
        final SpellAbility ability = card.getFirstSpellAbility();
        ability.setActivatingPlayer(card.getOwner());
        return InteractiveSnapshotExtractor.castCost(ability);
    }

    private static void pendingEffectsAreShown() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        final Card warchief = addCard("Workshop Warchief", player, ZoneType.Hand);
        final Card bears = addCard("Grizzly Bears", player, ZoneType.Battlefield);
        final SpellAbility blitz = warchief.getSpellAbilities()
                .stream().filter(SpellAbility::isBlitz).findFirst().orElseThrow();
        blitz.setActivatingPlayer(player);
        blitz.resolve();
        final Card cast = game.getCardsIn(ZoneType.Battlefield).stream()
                .filter(card -> card.getName().equals("Workshop Warchief")).findFirst().orElseThrow();
        assertEquals(
                List.of("Sacrifice " + cast + " at the beginning of the next end step."),
                InteractiveSnapshotExtractor.cardDto(game, cast, false, player).pendingEffects);
        assertEquals(List.of(), InteractiveSnapshotExtractor.cardDto(game, bears, false, player).pendingEffects);
        final Card winds = addCard("Winds of Abandon", player, ZoneType.Hand);
        final String each = winds.getSpells().stream().filter(ability -> ability.getDescription().startsWith("Overload"))
                .map(InteractiveSnapshotExtractor::sourceAbilityText).findFirst().orElseThrow();
        assertEquals("Exile each creature you don't control. For each creature exiled this way, its controller"
                + " searches their library for a basic land card. Those players put those cards onto the battlefield"
                + " tapped, then shuffle.", each);
        assertEquals(each.replace("Exile each", "Exile target"),
                InteractiveSnapshotExtractor.sourceAbilityText(winds.getFirstSpellAbility()));
    }

    private static void combatPreviewDoesNotUseAiCache() {
        final Game game = newGame();
        final Player player = game.getPlayers().get(0);
        final Player opponent = game.getPlayers().get(1);
        final Card attacker = addCard("Grizzly Bears", player, ZoneType.Battlefield);
        final Card blocker = addCard("Grizzly Bears", opponent, ZoneType.Battlefield);
        final Combat combat = new Combat(player);
        game.getPhaseHandler().setCombat(combat);
        combat.addAttacker(attacker, opponent);
        combat.addBlocker(attacker, blocker);

        final Card fog = resolveFog(player);
        assertEquals(false, InteractiveSnapshotExtractor.cardDto(game, blocker, false, opponent).wouldDieInCombat);
        game.getAction().exileEffect(fog);
        assertEquals(2, ComputerUtilCombat.predictDamageTo(blocker, 2, attacker, true));

        AiCache.clear(game);
        final Card nextFog = resolveFog(player);
        assertEquals(0, ComputerUtilCombat.predictDamageTo(blocker, 2, attacker, true));
        game.getAction().exileEffect(nextFog);
        assertEquals(true, InteractiveSnapshotExtractor.cardDto(game, blocker, false, opponent).wouldDieInCombat);
        assertEquals(0, ComputerUtilCombat.predictDamageTo(blocker, 2, attacker, true));
    }

    private static void legacyRestoreClearsAiCache() {
        final Game game = newGame();
        final ManaBrewInteractiveSession session = new ManaBrewInteractiveSession("legacy-restore", bytes -> {
                    try {
                        return java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
                    } catch (java.security.NoSuchAlgorithmException e) {
                        throw new AssertionError(e);
                    }
                });
        session.attach(game.getMatch(), game, Set.of(), true);
        final Player player = game.getPlayers().get(0);
        final Player opponent = game.getPlayers().get(1);
        final Card attacker = addCard("Grizzly Bears", player, ZoneType.Battlefield);
        final var snapshot = session.captureSnapshot();
        resolveFog(player);
        assertEquals(0, ComputerUtilCombat.predictDamageTo(opponent, 2, attacker, true));

        session.restoreSnapshot(snapshot, player);
        final Card restoredAttacker = game.findById(attacker.getId());
        assertEquals(2, ComputerUtilCombat.predictDamageTo(opponent, 2, restoredAttacker, true));
    }

    private static ManaBrewInteractiveSession snapshotSession(Game game) {
        final ManaBrewInteractiveSession session = new ManaBrewInteractiveSession("stack-rollback", bytes -> {
            try {
                return java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
            } catch (java.security.NoSuchAlgorithmException e) {
                throw new AssertionError(e);
            }
        });
        session.attach(game.getMatch(), game, Set.of(), true);
        return session;
    }

    private static SpellAbility pushSpell(Game game, Player owner, String name, GameObject target) {
        Card card = addCard(name, owner, ZoneType.Hand);
        owner.getZone(ZoneType.Hand).remove(card);
        game.getStackZone().add(card);
        card.setZone(game.getStackZone());
        SpellAbility ability = card.getFirstSpellAbility();
        ability.setActivatingPlayer(owner);
        if (target != null) ability.getTargets().add(target);
        game.getStack().add(ability);
        return game.getStack().peekAbility();
    }

    private static List<SpellAbilityStackInstance> stackEntries(Game game) {
        List<SpellAbilityStackInstance> entries = new ArrayList<>();
        for (SpellAbilityStackInstance entry : game.getStack()) entries.add(entry);
        return entries;
    }

    private static void stackRollback(String response, boolean restorePriority) {
        Game game = newGame();
        Player p = game.getPlayers().get(0);
        Player q = game.getPlayers().get(1);
        p.setLife(40, null);
        q.setLife(40, null);
        game.getPhaseHandler().onStackResolved();
        SpellAbility bear = pushSpell(game, p, "Grizzly Bears", null);
        GameObject target = response.equals("Lightning Bolt") ? p : bear;
        SpellAbility answer = pushSpell(game, q, response, target);
        assertEquals(response, answer.getHostCard().getName());
        assertEquals(2, game.getStack().size());
        assertEquals(target, answer.getTargets().get(0));
        checkStackRollback(game, p, answer, target, bear, null, restorePriority);
    }

    private static void abilityStackRollback(boolean triggered, boolean restorePriority) {
        Game game = newGame();
        Player p = game.getPlayers().get(0);
        Player q = game.getPlayers().get(1);
        p.setLife(40, null);
        q.setLife(40, null);
        game.getPhaseHandler().onStackResolved();
        Card source = addCard(triggered ? "Luminarch Aspirant" : "Prodigal Pyromancer", p, ZoneType.Battlefield);
        source.setSickness(false);
        GameObject abilityTarget = triggered ? source : q;
        SpellAbility ability;
        if (triggered) {
            Trigger trigger = source.getTriggers().get(0);
            SpellAbility inner = trigger.ensureAbility();
            inner.setActivatingPlayer(p);
            inner.getTargets().add(abilityTarget);
            ability = new WrappedAbility(trigger, inner, p);
        } else {
            ability = source.getSpellAbilities().stream().filter(sa -> sa.isActivatedAbility() && !sa.isManaAbility())
                    .findFirst().orElseThrow();
            ability.getTargets().add(abilityTarget);
        }
        ability.setActivatingPlayer(p);
        game.getStack().add(ability);
        SpellAbility liveAbility = game.getStack().peekAbility();
        assertEquals(triggered, liveAbility.isTrigger());
        assertEquals(abilityTarget, liveAbility.getTargets().get(0));
        SpellAbility stifle = pushSpell(game, q, "Stifle", liveAbility);
        assertEquals("Stifle", stifle.getHostCard().getName());
        assertEquals(2, game.getStack().size());
        checkStackRollback(game, p, stifle, liveAbility, liveAbility, abilityTarget, restorePriority);
    }

    private static void checkStackRollback(Game game, Player p, SpellAbility top, GameObject target,
            SpellAbility bottom, GameObject bottomTarget, boolean restorePriority) {
        ManaBrewInteractiveSession session = snapshotSession(game);
        List<SpellAbilityStackInstance> before = stackEntries(game);
        var snapshot = session.captureSnapshot();
        top.getTargets().clear();
        if (bottomTarget != null) bottom.getTargets().clear();
        game.getStack().remove(before.get(0));
        p.setLife(17, null);
        game.getGameLog().add(GameLogEntryType.TURN, "discarded-rollback-marker");
        // A later capture must not invalidate an earlier standalone mark.
        session.captureSnapshot();
        if (restorePriority) session.restoreSnapshot(snapshot, p); else session.restoreSnapshot(snapshot);
        List<SpellAbilityStackInstance> after = stackEntries(game);
        assertEquals(2, after.size());
        if (after.get(0) != before.get(0) || after.get(1) != before.get(1)
                || after.get(0).getSpellAbility() != top || after.get(1).getSpellAbility() != bottom
                || top.getTargets().get(0) != target
                || (bottomTarget != null && bottom.getTargets().get(0) != bottomTarget)) {
            throw new AssertionError("stack identity or target changed during rollback");
        }
        assertEquals(40, p.getLife());
        assertEquals(false, game.getGameLog().getAllEntries().stream()
                .anyMatch(entry -> entry.message().equals("discarded-rollback-marker")));
    }

    private static void moveController(Game game, Card card, Player old, Player next) {
        old.getZone(ZoneType.Battlefield).remove(card);
        card.setController(next, game.getNextTimestamp());
        next.getZone(ZoneType.Battlefield).add(card);
        card.setZone(next.getZone(ZoneType.Battlefield));
    }

    private static void successiveControllerRollback() {
        Game game = newGame();
        Player p = game.getPlayers().get(0);
        Player q = game.getPlayers().get(1);
        Card card = addCard("Grizzly Bears", p, ZoneType.Battlefield);
        ManaBrewInteractiveSession session = snapshotSession(game);
        var original = session.captureSnapshot();
        moveController(game, card, p, q);
        var transferred = session.captureSnapshot();
        moveController(game, card, q, p);
        session.restoreSnapshot(transferred, p);
        assertEquals(q, card.getController());
        assertEquals(true, q.getCardsIn(ZoneType.Battlefield).contains(card));
        assertEquals(false, p.getCardsIn(ZoneType.Battlefield).contains(card));
        session.restoreSnapshot(original, p);
        assertEquals(p, card.getController());
        assertEquals(true, p.getCardsIn(ZoneType.Battlefield).contains(card));
        assertEquals(false, q.getCardsIn(ZoneType.Battlefield).contains(card));
        if (game.findById(card.getId()) != card) throw new AssertionError("card identity changed");
        // Capture again after rollback: the shared recorder must describe the restored
        // live state, not the previously captured branch.
        var afterRollback = session.captureSnapshot();
        moveController(game, card, p, q);
        session.restoreSnapshot(afterRollback, p);
        assertEquals(p, card.getController());
        assertEquals(true, p.getCardsIn(ZoneType.Battlefield).contains(card));
    }

    private static void chronicleHidesHiddenCards() {
        final Game game = newGame();
        final Player p = game.getPlayers().get(0);
        final GameChronicle chronicle = new GameChronicle(game);
        final var action = game.getAction();

        final Card morph = addCard("Exalted Angel", p, ZoneType.Hand);
        final SpellAbility faceDown = morph.getAllPossibleAbilities(p, false).stream()
                .filter(SpellAbility::isCastFaceDown).findFirst().orElseThrow();
        faceDown.setActivatingPlayer(p);
        faceDown.setHostCard(action.moveToStack(morph, faceDown));
        game.getStack().add(faceDown);
        game.getStack().resolveStack();
        final Card permanent = p.getCardsIn(ZoneType.Battlefield).get(0);
        assertEquals(true, permanent.isFaceDown());
        game.fireEvent(new forge.game.event.GameEventAddLog(
                GameLogEntryType.ZONE_CHANGE, "Exalted Angel (" + permanent.getId() + ") moved.", permanent));

        final Card drawn = addCard("Fog", p, ZoneType.Library);
        action.moveToHand(drawn, null);
        game.fireEvent(new forge.game.event.GameEventAddLog(
                GameLogEntryType.STACK_RESOLVE, "p1 puts Fog (" + drawn.getId() + ") into their hand."));

        final Card foretold = addCard("Lightning Bolt", p, ZoneType.Hand);
        final Card faceDownExile = action.exile(foretold, null, null);
        faceDownExile.turnFaceDown(true);
        final Card milled = addCard("Hill Giant", p, ZoneType.Library);
        action.exile(milled, null, null);
        assertEquals(false, game.getGameLog().getAllEntries().toString().contains("Lightning Bolt"));

        String text = chronicle.json();
        assertEquals(false, text.contains("Lightning Bolt"));
        assertEquals(true, text.contains("a hidden card was put into Exile from Hand."));
        assertEquals(true, text.contains("Hill Giant was put into Exile from Library."));
        assertEquals(false, text.contains("Exalted Angel") || text.contains("Fog"));
        assertEquals(true, text.contains("p1 puts a hidden card into their hand."));

        final int before = game.getGameLog().size();
        final Card bear = addCard("Grizzly Bears", p, ZoneType.Battlefield);
        action.moveToHand(bear, null);
        assertEquals(true, chronicle.json().contains("Grizzly Bears was put into"));
        game.getGameLog().truncateTo(before);
        assertEquals(text, chronicle.json());
    }

    private static Game newGame() {
        final List<RegisteredPlayer> players = List.of(
                new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("p1", null)),
                new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("p2", null)));
        final GameRules rules = new GameRules(GameType.Constructed);
        final Match match = new Match(rules, players, "InteractiveSnapshotExtractorTest");
        final Game game = new Game(players, rules, match);
        game.setAge(GameStage.Play);
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1, game.getPlayers().get(0));
        return game;
    }

    private static Card addCard(final String name, final Player owner, final ZoneType zone) {
        StaticData.instance().attemptToLoadCard(name);
        final Card card = Card.fromPaperCard(FModel.getMagicDb().getCommonCards().getCard(name), owner);
        card.setGameTimestamp(owner.getGame().getNextTimestamp());
        owner.getZone(zone).add(card);
        return card;
    }

    private static Card resolveFog(final Player player) {
        final SpellAbility fog = addCard("Fog", player, ZoneType.Graveyard).getFirstSpellAbility();
        fog.setActivatingPlayer(player);
        fog.resolve();
        return player.getCardsIn(ZoneType.Command).stream()
                .filter(card -> card.getEffectSource() == fog.getHostCard())
                .findFirst().orElseThrow();
    }

    private static void assertEquals(final Object expected, final Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected " + expected + " but got " + actual);
        }
    }
}
