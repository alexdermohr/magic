package forge.harness.host;

import forge.card.MagicColor;
import forge.card.mana.ManaCost;
import forge.card.mana.ManaCostShard;
import forge.game.mana.Mana;
import forge.game.mana.ManaCostBeingPaid;
import forge.game.mana.ManaPool;
import forge.harness.common.AutoPay;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.deck.DeckSection;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.ability.AbilityFactory;
import forge.game.card.Card;
import forge.game.card.CardCollection;
import forge.game.card.CounterEnumType;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.spellability.SpellAbilityStackInstance;
import forge.game.trigger.Trigger;
import forge.game.trigger.TriggerHandler;
import forge.game.trigger.WrappedAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.harness.common.ActionSpace;
import forge.harness.common.HeadlessGuiBase;
import forge.harness.common.SnapshotExtractor;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

public final class ManaBrewInteractiveControllerTest {
    private ManaBrewInteractiveControllerTest() {}

    public static void main(final String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase("forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });

        final List<String> failures = new ArrayList<>();
        run("animateTargetIntent", ManaBrewInteractiveControllerTest::animateTargetIntent, failures);
        run("trampleAssignsPastKorFirewalker", () -> trampleAssignsPastBlockerByToughness("Kor Firewalker", 2), failures);
        run("trampleAssignsPastDarksteelMyr", () -> trampleAssignsPastBlockerByToughness("Darksteel Myr", 1), failures);
        run("costedTriggerIsNotConfirmedUpFront", ManaBrewInteractiveControllerTest::costedTriggerIsNotConfirmedUpFront, failures);
        run("swordOfSinewAndSteelCanTargetArtifactCreature", ManaBrewInteractiveControllerTest::swordOfSinewAndSteelCanTargetArtifactCreature, failures);
        run("sacrificeCostCanBeCancelled", ManaBrewInteractiveControllerTest::sacrificeCostCanBeCancelled, failures);
        for (String land : List.of("Island", "City of Brass")) {
            for (String response : List.of("Counterspell", "Mana Drain", "Deflecting Swat", "Lightning Bolt")) {
                run("stackPaymentCancellation/" + land + "/" + response,
                        () -> stackPaymentCancellation(land, response), failures);
            }
        }
        run("blightCostOnLoneCreatureCanBeDeclined", ManaBrewInteractiveControllerTest::blightCostOnLoneCreatureCanBeDeclined, failures);
        run("glarbPlaysLandFromTopOfLibrary", ManaBrewInteractiveControllerTest::glarbPlaysLandFromTopOfLibrary, failures);
        run("announcedXCountsImprovise", ManaBrewInteractiveControllerTest::announcedXCountsImprovise, failures);
        run("flavorNamedCommanderIsFoundInTheDeck", ManaBrewInteractiveControllerTest::flavorNamedCommanderIsFoundInTheDeck, failures);
        run("faceDownRevealWaitsOnlyForPlayersInTheGame", ManaBrewInteractiveControllerTest::faceDownRevealWaitsOnlyForPlayersInTheGame, failures);

        run("hybridManaPayments", ManaBrewInteractiveControllerTest::hybridManaPayments, failures);
        run("coloredXPaymentProbePreservesDistinctColors", ManaBrewInteractiveControllerTest::coloredXPaymentProbePreservesDistinctColors, failures);
        if (!failures.isEmpty()) {
            System.err.println("ManaBrewInteractiveControllerTest: " + failures.size() + " failed: " + failures);
            System.exit(1);
        }
        System.exit(0);
    }

    private static SpellAbility push(Fixture f, Player owner, String name, forge.game.GameObject target) {
        Card c=f.add(name,owner,ZoneType.Hand);
        owner.getZone(ZoneType.Hand).remove(c);
        f.game.getStackZone().add(c);
        c.setZone(f.game.getStackZone());
        SpellAbility sa=c.getFirstSpellAbility();
        sa.setActivatingPlayer(owner);
        if(target!=null)sa.getTargets().add(target);
        f.game.getStack().add(sa);
        return f.game.getStack().peekAbility();
    }

    private static void stackPaymentCancellation(String landName,String response) {
        Fixture f=new Fixture();
        Player other=f.game.getPlayers().get(1);
        f.p.setLife(40,null);
        other.setLife(40,null);
        Card land=f.add(landName,f.p,ZoneType.Battlefield);
        Card payFor=f.add("Divination",f.p,ZoneType.Hand);
        SpellAbility bear=push(f,f.p,"Grizzly Bears",null);
        SpellAbility counter=push(f,other,response,response.equals("Lightning Bolt")?f.p:bear);
        if(!counter.getHostCard().getName().equals(response)||f.game.getStack().size()!=2)
            throw new AssertionError("fixture stack");
        f.game.getAction().checkStaticAbilities();
        SpellAbility pay=payFor.getFirstSpellAbility();
        pay.setActivatingPlayer(f.p);
        f.bridge.answers.add(input->{
            assertEquals("payManaCost",input.get("type").getAsString(),"first prompt");
            var action=input.getAsJsonArray("actions").asList().stream().map(x->x.getAsJsonObject())
                .filter(x->x.get("type").getAsString().equals("activateManaAbility")&&x.get("cardId").getAsString().equals(SnapshotExtractor.javaCardId(land))).findFirst().orElseThrow();
            return "{\"type\":\"payManaCost\",\"output\":{\"type\":\"act\",\"actionId\":"+action.get("id")+"}}";
        });
        f.bridge.answers.add(input->{
            assertEquals("payManaCost",input.get("type").getAsString(),"second prompt");
            assertTrue(land.isTapped(),"land not tapped");
            assertTrue(f.p.getManaPool().getAmountOfColor(MagicColor.BLUE)+f.p.getManaPool().getAmountOfColor(MagicColor.WHITE)+f.p.getManaPool().getAmountOfColor(MagicColor.BLACK)+f.p.getManaPool().getAmountOfColor(MagicColor.RED)+f.p.getManaPool().getAmountOfColor(MagicColor.GREEN)>0,"no floated mana");
            return "{\"type\":\"payManaCost\",\"output\":{\"type\":\"cancel\"}}";
        });
        boolean paid=f.controller.payManaCost(new ManaCost("2 U"),null,pay,"test",null,false);
        assertTrue(!paid,"cancel paid");
        assertEquals(2,f.bridge.prompts.size(),"prompt count");
        assertTrue(!land.isTapped(),"tap not undone");
        assertTrue(f.p.getManaPool().isEmpty(),"pool not undone");
        assertEquals(40,f.p.getLife(),"life");
        List<SpellAbilityStackInstance> stack=new ArrayList<>();
        for(SpellAbilityStackInstance e:f.game.getStack())stack.add(e);
        assertEquals(2,stack.size(),"stack size");
        assertTrue(stack.get(0).getSpellAbility()==counter&&stack.get(1).getSpellAbility()==bear,"stack order/identity");
        assertTrue(counter.getTargets().get(0)==(response.equals("Lightning Bolt")?f.p:bear),"target identity");
        System.out.println("MANA_CANCEL_STACK "+landName+" "+response+" PASS");
    }

    private static void run(final String name, final Runnable test, final List<String> failures) {
        try {
            test.run();
            System.out.println("PASS " + name);
        } catch (final AssertionError | RuntimeException e) {
            System.out.println("FAIL " + name + ": " + e);
            failures.add(name);
        }
    }

    private static void animateTargetIntent() {
        final Fixture f = new Fixture();
        final Card source = f.add("Kitesail Larcenist", f.p, ZoneType.Battlefield);
        final Card own = f.add("Grizzly Bears", f.p, ZoneType.Battlefield);
        final Card opponent = f.add("Grizzly Bears", f.game.getPlayers().get(1), ZoneType.Battlefield);
        final String destructive = source.getSVar("TrigAnimate");
        if (destructive == null || destructive.isEmpty()) throw new AssertionError("card script not loaded");
        assertIntent(f, source, own, opponent, destructive, "debuff", true);
        assertIntent(f, source, own, opponent, "AB$ Animate | Cost$ 0 | ValidTgts$ Artifact,Creature | Types$ Creature | Power$ 4 | Toughness$ 4 | Duration$ UntilEndOfTurn", "buff", false);
        assertIntent(f, source, own, opponent, "AB$ Animate | Cost$ 0 | ValidTgts$ Artifact,Creature | RemoveAllAbilities$ True | RemoveCardTypes$ True | Types$ Creature,Elk | Power$ 3 | Toughness$ 3 | Duration$ Permanent", "buff", false);
        assertIntent(f, source, own, opponent, "AB$ Animate | Cost$ 0 | ValidTgts$ Artifact,Creature | RemoveCardTypes$ True | Types$ Artifact,Treasure | Duration$ Permanent", "buff", false);
    }

    private static void assertIntent(final Fixture f, final Card source, final Card own,
            final Card opponent, final String script, final String expected, final boolean hostile) {
        final SpellAbility ability = AbilityFactory.getAbility(script, source);
        ability.setActivatingPlayer(f.p);
        try {
            final var method = ManaBrewInteractiveSession.class.getDeclaredMethod(
                    "publishTargetPrompt", int.class, SpellAbility.class, List.class, boolean.class);
            method.setAccessible(true);
            final List<org.apache.commons.lang3.tuple.Pair<forge.game.GameEntity, forge.game.GameObject>> candidates = List.of(
                    org.apache.commons.lang3.tuple.Pair.of(own, own),
                    org.apache.commons.lang3.tuple.Pair.of(opponent, opponent));
            method.invoke(f.session, 0, ability, candidates, false);
            final JsonObject input = f.session.openPrompt().getAsJsonObject("input");
            if (!expected.equals(input.get("intent").getAsString())
                    || hostile != input.get("hostile").getAsBoolean()
                    || input.getAsJsonArray("candidates").size() != 2) {
                throw new AssertionError("expected " + expected + "/" + hostile + " but got " + input);
            }
        } catch (ReflectiveOperationException e) {
            throw new AssertionError(e);
        }
    }

    private static void trampleAssignsPastBlockerByToughness(final String blockerName, final int toughness) {
        final Fixture f = new Fixture();
        final Card attacker = f.add("Ball Lightning", f.p, ZoneType.Battlefield);
        final Card blocker = f.add(blockerName, f.game.getPlayers().get(1), ZoneType.Battlefield);
        final CardCollection blockers = new CardCollection(blocker);

        ManaBrewInteractiveController.validateCombatDamageAssignment(
                assignment(blocker, toughness, 6 - toughness), attacker, blockers, 6, false, false);

        try {
            ManaBrewInteractiveController.validateCombatDamageAssignment(
                    assignment(blocker, toughness - 1, 7 - toughness), attacker, blockers, 6, false, false);
        } catch (final IllegalArgumentException expected) {
            return;
        }
        throw new AssertionError("trample damage reached the player past a " + blockerName
                + " without lethal damage assigned");
    }

    private static Map<Card, Integer> assignment(final Card blocker, final int toBlocker, final int toPlayer) {
        final Map<Card, Integer> map = new LinkedHashMap<>();
        map.put(blocker, toBlocker);
        map.put(null, toPlayer);
        return map;
    }

    private static void costedTriggerIsNotConfirmedUpFront() {
        final Fixture f = new Fixture();
        final Card host = f.add("Artist's Talent", f.p, ZoneType.Battlefield);
        f.add("Grizzly Bears", f.p, ZoneType.Hand);
        final Trigger trigger = TriggerHandler.parseTrigger(
                "Mode$ SpellCast | ValidCard$ Card.nonCreature | ValidActivatingPlayer$ You | TriggerZones$ Battlefield | Execute$ TrigDiscard",
                host, true);
        final SpellAbility ability = AbilityFactory.getAbility("AB$ Draw | Cost$ Discard<1/Card>", host);
        ability.setActivatingPlayer(f.p);
        ability.setOptionalTrigger(true);
        trigger.setOverridingAbility(ability);

        final boolean accepted = f.controller.confirmTrigger(new WrappedAbility(trigger, ability, f.p));

        assertTrue(accepted, "a costed optional trigger was declined before its cost was offered");
        assertTrue(f.bridge.prompts.isEmpty(), "a costed optional trigger asked for confirmation: " + f.bridge.prompts);
    }

    private static void swordOfSinewAndSteelCanTargetArtifactCreature() {
        final Fixture f = new Fixture();
        final Card sword = f.add("Sword of Sinew and Steel", f.p, ZoneType.Battlefield);
        final Card ornithopter = f.add("Ornithopter", f.game.getPlayers().get(1), ZoneType.Battlefield);
        f.game.getAction().checkStaticAbilities();
        final SpellAbility ability = sword.getTriggers().get(0).ensureAbility();
        ability.setActivatingPlayer(f.p);
        final JsonObject target = new JsonObject();
        target.addProperty("kind", "card");
        target.addProperty("id", SnapshotExtractor.javaCardId(ornithopter));
        f.bridge.answers.add(input -> {
            assertEquals("chooseBoardTargets", input.get("type").getAsString(), "prompt type");
            assertTrue(input.getAsJsonArray("candidates").contains(target),
                    "artifact creature missing from target candidates: " + input);
            return "{\"type\":\"chooseBoardTargets\",\"output\":{\"type\":\"boardTargets\",\"chosen\":[" + target + "]}}";
        });

        f.controller.playSpellAbilityNoStack(ability, true);

        assertEquals(1, f.bridge.prompts.size(), "prompts");
        assertTrue(ornithopter.getOwner().getCardsIn(ZoneType.Graveyard).contains(ornithopter),
                "targeted Ornithopter was not destroyed: " + ornithopter.getZone());
    }

    private static void sacrificeCostCanBeCancelled() {
        final Fixture f = new Fixture();
        final Card host = f.add("Grizzly Bears", f.p, ZoneType.Battlefield);
        f.add("Hill Giant", f.p, ZoneType.Battlefield);
        final SpellAbility sa = AbilityFactory.getAbility(
                "AB$ Pump | Cost$ Sac<1/Creature> | Defined$ Self | NumAtt$ +1", host);
        sa.setActivatingPlayer(f.p);
        f.bridge.answers.add(input -> "{\"type\":\"chooseBoardTargets\",\"output\":{\"type\":\"cancel\"}}");

        f.controller.playSpellAbilityNoStack(sa, false);

        assertEquals(1, f.bridge.prompts.size(), "prompts");
        final JsonObject prompt = f.bridge.prompts.get(0);
        assertEquals("chooseBoardTargets", prompt.get("type").getAsString(), "prompt type");
        assertTrue(prompt.get("cancellable").getAsBoolean(), "sacrifice cost prompt was not cancellable");
        assertEquals(2, f.p.getCardsIn(ZoneType.Battlefield).size(), "creatures on the battlefield after cancel");
    }

    private static void blightCostOnLoneCreatureCanBeDeclined() {
        final Fixture f = new Fixture();
        final Card scrounger = f.add("Scuzzback Scrounger", f.p, ZoneType.Battlefield);
        final SpellAbility ability = scrounger.getTriggers().get(0).ensureAbility();
        ability.setActivatingPlayer(f.p);
        f.bridge.answers.add(input ->
                "{\"type\":\"chooseCards\",\"output\":{\"type\":\"chooseCardsDecision\",\"chosenCardIds\":[]}}");

        f.controller.playSpellAbilityNoStack(ability, false);

        assertEquals(1, f.bridge.prompts.size(), "prompts");
        final JsonObject prompt = f.bridge.prompts.get(0);
        assertEquals("chooseCards", prompt.get("type").getAsString(), "prompt type");
        assertEquals(0, prompt.get("min").getAsInt(), "blight cost prompt min");
        assertEquals(0, scrounger.getCounters(CounterEnumType.M1M1), "-1/-1 counters after declining blight");
        assertEquals(1, f.p.getCardsIn(ZoneType.Battlefield).size(), "permanents after declining blight");
    }

    private static void glarbPlaysLandFromTopOfLibrary() {
        final Fixture f = new Fixture();
        f.add("Glarb, Calamity's Augur", f.p, ZoneType.Battlefield);
        final Card island = f.add("Island", f.p, ZoneType.Library);
        f.game.getAction().checkStaticAbilities();
        SpellAbility landPlay = null;
        for (final SpellAbility sa : ActionSpace.getPossibleActions(f.p, false)) {
            if (sa.isLandAbility() && sa.getHostCard() == island) {
                landPlay = sa;
            }
        }
        assertTrue(landPlay != null, "land play from the top of the library was not offered");

        assertTrue(f.controller.playChosenSpellAbility(landPlay), "land play from the top of the library failed");

        assertEquals(0, f.p.getCardsIn(ZoneType.Library).size(), "cards left in the library");
        assertEquals(2, f.p.getCardsIn(ZoneType.Battlefield).size(), "permanents after playing the land");
    }

    private static void announcedXCountsImprovise() {
        final Fixture f = new Fixture();
        final Card whir = f.add("Whir of Invention", f.p, ZoneType.Hand);
        for (int i = 0; i < 4; i++) {
            f.add("Island", f.p, ZoneType.Battlefield);
        }
        for (int i = 0; i < 6; i++) {
            f.add("Howling Mine", f.p, ZoneType.Battlefield);
        }
        f.game.getAction().checkStaticAbilities();
        final SpellAbility sa = whir.getFirstSpellAbility();
        sa.setActivatingPlayer(f.p);
        f.bridge.answers.add(input ->
                "{\"type\":\"chooseNumber\",\"output\":{\"chosenNumber\":" + input.get("max").getAsInt() + "}}");

        f.controller.announceRequirements(sa, 0, Integer.MAX_VALUE, "X");

        assertEquals(1, f.bridge.prompts.size(), "prompts");
        final int max = f.bridge.prompts.get(0).get("max").getAsInt();
        assertTrue(max > 1, "X cap ignored improvise: max " + max + " with 4 Islands and 6 artifacts");
    }

    private static void flavorNamedCommanderIsFoundInTheDeck() {
        for (final ManaBrewEngineAdapter.CardIdentity commander : List.of(
                new ManaBrewEngineAdapter.CardIdentity("The Howling Abomination", "SLX", "13", false),
                new ManaBrewEngineAdapter.CardIdentity("The Howling Abomination", "SLD", "431", false),
                new ManaBrewEngineAdapter.CardIdentity("The Howling Abomination", null, null, false))) {
            final ManaBrewEngineAdapter.PlayerConfig config = new ManaBrewEngineAdapter.PlayerConfig(
                    "p",
                    List.of(commander, new ManaBrewEngineAdapter.CardIdentity("Forest", "EOE", "266", false)),
                    null,
                    null,
                    List.of("The Howling Abomination"),
                    false,
                    false);

            final Deck deck = ManaBrewEngineAdapter.buildDeck(config, new ArrayList<>());

            final String printing = commander.getSetCode() + "/" + commander.getCollectorNumber();
            assertEquals(1, deck.get(DeckSection.Commander).countAll(), "commander section for " + printing);
            assertEquals(1, deck.get(DeckSection.Main).countAll(), "main deck for " + printing);
        }
    }

    private static void faceDownRevealWaitsOnlyForPlayersInTheGame() {
        final Fixture f = new Fixture(4);
        final List<Player> others = new ArrayList<>(f.game.getPlayers());
        others.remove(f.p);
        for (final Player other : others) {
            f.add("Grizzly Bears", other, ZoneType.Battlefield).turnFaceDown(true);
        }
        f.bridge.answers.add(input -> {
            assertEquals("revealCards", input.get("type").getAsString(), "prompt while in the game");
            return "{\"type\":\"revealCards\",\"output\":{\"type\":\"revealCardsAcknowledged\"}}";
        });
        others.get(0).concede();
        f.game.getAction().checkGameOverCondition();
        assertEquals(1, f.bridge.prompts.size(), "reveals while in the game");

        f.p.concede();
        f.game.getAction().checkGameOverCondition();
        others.get(1).concede();
        f.game.getAction().checkGameOverCondition();
        assertEquals(1, f.bridge.prompts.size(), "reveals after leaving the game");
        assertTrue(f.game.isGameOver(), "game did not end");
        assertTrue(others.get(2).getOutcome().hasWon(), "last player did not win");
    }

    private static void assertTrue(final boolean condition, final String message) {
        if (!condition) {
            throw new AssertionError(message);
        }
    }

    private static void assertEquals(final Object expected, final Object actual, final String what) {
        if (!expected.equals(actual)) {
            throw new AssertionError(what + ": expected " + expected + " but was " + actual);
        }
    }

    private static final class ScriptedBridge implements InteractiveBridge {
        final List<JsonObject> prompts = new ArrayList<>();
        final Deque<Function<JsonObject, String>> answers = new ArrayDeque<>();

        @Override
        public String exchange(final String promptJson) {
            final JsonObject input = JsonParser.parseString(promptJson).getAsJsonObject().getAsJsonObject("input");
            prompts.add(input);
            final Function<JsonObject, String> answer = answers.poll();
            if (answer == null) {
                throw new AssertionError("unexpected prompt: " + input);
            }
            return answer.apply(input);
        }

        @Override
        public void publishState() {}

        @Override
        public void publishDirective(final int playerIndex, final String directiveJson) {}
    }

    private static final class Fixture {
        final Game game;
        final Player p;
        final ScriptedBridge bridge = new ScriptedBridge();
        final ManaBrewInteractiveController controller;
        final ManaBrewInteractiveSession session;

        Fixture() {
            this(2);
        }

        Fixture(final int playerCount) {
            final List<RegisteredPlayer> players = new ArrayList<>();
            final Deck deck = new Deck();
            for (int i = 1; i <= playerCount; i++) {
                players.add(new RegisteredPlayer(deck).setPlayer(new LobbyPlayerAi("p" + i, null)));
            }
            final GameRules rules = new GameRules(GameType.Constructed);
            final Match match = new Match(rules, players, "ManaBrewInteractiveControllerTest");
            game = new Game(players, rules, match);
            game.setAge(GameStage.Play);
            p = game.getPlayers().get(0);
            game.getPhaseHandler().devModeSet(PhaseType.MAIN1, p);
            game.getPhaseHandler().onStackResolved();
            ManaBrewInteractiveSession.setBridge(bridge);
            session = new ManaBrewInteractiveSession("test", bytes -> {
                    try {
                        return java.security.MessageDigest.getInstance("SHA-256").digest(bytes);
                    } catch (java.security.NoSuchAlgorithmException e) {
                        throw new AssertionError(e);
                    }
                });
            session.attach(match, game, Set.of(), false);
            controller = new ManaBrewInteractiveController(game, p, p.getLobbyPlayer(), session);
            p.dangerouslySetController(controller);
        }

        Card add(final String name, final Player owner, final ZoneType zone) {
            IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
            if (paper == null) {
                StaticData.instance().attemptToLoadCard(name);
                paper = FModel.getMagicDb().getCommonCards().getCard(name);
            }
            final Card card = Card.fromPaperCard(paper, owner);
            card.setGameTimestamp(game.getNextTimestamp());
            owner.getZone(zone).add(card);
            return card;
        }
    }
    private static void hybridManaPayments() {
        final Player p = newGame().getPlayers().get(0);
        final Card whiteSource = add("Plains", p);
        final Card blackSource = add("Swamp", p);
        final SpellAbility sa = add("Beseech the Queen", p).getFirstSpellAbility();
        sa.setActivatingPlayer(p);
        final ManaPool pool = p.getManaPool();

        final String[] costs = {"2/B", "2/B", "2/B", "2/B 2/B 2/B", "2/B 2/B", "1 W", "2/B", "2/B"};
        final int[] whites = {2, 2, 1, 6, 2, 2, 1, 0};
        final int[] blacks = {0, 0, 0, 0, 1, 0, 0, 1};
        final boolean[] tests = {true, false, true, false, true, false, false, false};
        final boolean[] payable = {true, true, false, true, true, true, false, true};
        final int[] leftW = {2, 0, 1, 0, 2, 0, 1, 0};
        final int[] leftB = {0, 0, 0, 0, 1, 0, 0, 0};
        for (int i = 0; i < costs.length; i++) {
            pool.resetPool();
            sa.getPayingMana().clear();
            for (int n = 0; n < whites[i]; n++) {
                pool.addManaNoEvent(new Mana(MagicColor.WHITE, whiteSource, null, p));
            }
            for (int n = 0; n < blacks[i]; n++) {
                pool.addManaNoEvent(new Mana(MagicColor.BLACK, blackSource, null, p));
            }
            final ManaCostBeingPaid cost = new ManaCostBeingPaid(new ManaCost(costs[i]));
            final List<Mana> spent = new ArrayList<>();
            final boolean paid = AutoPay.payManaCostFromPool(pool, cost, sa, tests[i], spent);
            if (paid != payable[i] || (paid && !cost.isPaid())) {
                throw new AssertionError("Unexpected hybrid payability in case " + i);
            }
            if (!paid) {
                pool.refundMana(spent);
            }
            if ((tests[i] || !paid) && !spent.isEmpty()) {
                throw new AssertionError("Refund did not clear spent mana in case " + i);
            }
            if (pool.getAmountOfColor(MagicColor.WHITE) != leftW[i]
                    || pool.getAmountOfColor(MagicColor.BLACK) != leftB[i]) {
                throw new AssertionError("Unexpected floating mana after case " + i);
            }
        }
        System.out.println("HYBRID_MANA_REGRESSION 8/8");
    }

    private static void coloredXPaymentProbePreservesDistinctColors() {
        final Player p = newGame().getPlayers().get(0);
        final Card white = add("Plains", p);
        final Card black = add("Swamp", p);
        final SpellAbility sa = add("Beseech the Queen", p).getFirstSpellAbility();
        sa.setActivatingPlayer(p);
        final ManaPool pool = p.getManaPool();
        final ManaCostBeingPaid cost = new ManaCostBeingPaid(new ManaCost("X"));
        cost.setXManaCostPaid(2, "WUBRGX");

        for (final boolean distinct : new boolean[] {false, true}) {
            pool.resetPool();
            pool.addManaNoEvent(new Mana(MagicColor.WHITE, white, null, p));
            pool.addManaNoEvent(new Mana(distinct ? MagicColor.BLACK : MagicColor.WHITE,
                    distinct ? black : white, null, p));
            if (ManaBrewInteractiveController.poolCanCover(pool, cost, sa) != distinct) {
                throw new AssertionError("Colored X probe did not preserve distinct-color requirement");
            }
            if (pool.getAmountOfColor(MagicColor.WHITE) != (distinct ? 1 : 2)
                    || pool.getAmountOfColor(MagicColor.BLACK) != (distinct ? 1 : 0)
                    || cost.getUnpaidShards(ManaCostShard.COLORED_X) != 2
                    || cost.getXManaCostPaidByColor() != null
                    || !sa.getPayingMana().isEmpty()) {
                throw new AssertionError("Colored X probe changed the original cost or mana pool");
            }
        }
        System.out.println("COLORED_X_PROBE 2/2");
    }

    private static Game newGame() {
        final List<RegisteredPlayer> players = new ArrayList<>();
        final Deck deck = new Deck();
        players.add(new RegisteredPlayer(deck).setPlayer(new LobbyPlayerAi("p1", null)));
        players.add(new RegisteredPlayer(deck).setPlayer(new LobbyPlayerAi("p2", null)));
        final GameRules rules = new GameRules(GameType.Constructed);
        final Game game = new Game(players, rules, new Match(rules, players, "ManaBrewInteractiveControllerTest"));
        game.setAge(GameStage.Play);
        return game;
    }

    private static Card add(final String name, final Player p) {
        IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
        if (paper == null) {
            StaticData.instance().attemptToLoadCard(name);
            paper = FModel.getMagicDb().getCommonCards().getCard(name);
        }
        final Card card = Card.fromPaperCard(paper, p);
        card.setGameTimestamp(p.getGame().getNextTimestamp());
        p.getZone(ZoneType.Battlefield).add(card);
        return card;
    }
}
