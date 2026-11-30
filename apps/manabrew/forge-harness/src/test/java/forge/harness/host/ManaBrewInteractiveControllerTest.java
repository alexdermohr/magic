package forge.harness.host;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.card.MagicColor;
import forge.card.mana.ManaCost;
import forge.card.mana.ManaCostShard;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.card.CardCollection;
import forge.game.mana.Mana;
import forge.game.mana.ManaCostBeingPaid;
import forge.game.mana.ManaPool;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.harness.common.AutoPay;
import forge.harness.common.HeadlessGuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ManaBrewInteractiveControllerTest {
    private ManaBrewInteractiveControllerTest() {}

    public static void main(final String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase("forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });

        trampleAssignsPastBlockerByToughness("Kor Firewalker", 2);
        trampleAssignsPastBlockerByToughness("Darksteel Myr", 1);
        hybridManaPayments();
        coloredXPaymentProbePreservesDistinctColors();
        System.exit(0);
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

    private static void trampleAssignsPastBlockerByToughness(final String blockerName, final int toughness) {
        final Game game = newGame();
        final Card attacker = add("Ball Lightning", game.getPlayers().get(0));
        final Card blocker = add(blockerName, game.getPlayers().get(1));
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
