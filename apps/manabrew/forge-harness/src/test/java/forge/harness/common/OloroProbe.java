package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import forge.util.MyRandom;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public final class OloroProbe {
    private static Card loadCard(String name, Player owner, Game game) {
        IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
        if (paper == null) {
            StaticData.instance().attemptToLoadCard(name);
            paper = FModel.getMagicDb().getCommonCards().getCard(name);
        }
        if (paper == null) throw new AssertionError("Missing card: " + name);
        Card card = Card.fromPaperCard(paper, owner);
        card.setGameTimestamp(game.getNextTimestamp());
        owner.getZone(ZoneType.Battlefield).add(card);
        return card;
    }

    private static Card loadReadyCard(String name, Player owner, Game game) {
        Card card = loadCard(name, owner, game);
        card.setSickness(false);
        return card;
    }

    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args.length > 0 ? args[0] : "forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        for (int life : new int[]{49, 50, 60}) scenario("Test of Endurance", life, life >= 50);
        scenario("Felidar Sovereign", 39, false);
        scenario("Felidar Sovereign", 40, true);
        scenario("Revel in Riches", 9, false);
        scenario("Revel in Riches", 10, true);
        System.out.println("UPKEEP_WIN_OK");
    }

    private static void scenario(String name, int life, boolean active) {
        int seats = 4;
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < seats; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setAiWorkLimit(20000);
        Game game = new Game(players, rules, new Match(rules, players, "OloroProbe"));
        game.setAge(GameStage.Play);
        Player attacker = game.getPlayers().get(0);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_ATTACKERS, attacker);
        game.getPhaseHandler().onStackResolved();
        Player nova = game.getPlayers().get(1);
        Card oloro = loadCard("Oloro, Ageless Ascetic", nova, game);
        nova.addCommander(oloro);
        game.getAction().moveTo(ZoneType.Command, oloro, null, null);
        boolean treasure = name.equals("Revel in Riches");
        if (treasure) {
            for (int i = 0; i < life; i++) loadCard("Goldhound", nova, game);
        } else {
            nova.setLife(life, null);
        }
        Card test = loadCard(name, nova, game);
        List<Card> alternatives = new ArrayList<>();
        for (Player p : game.getPlayers()) {
            if (treasure && p != nova) {
                for (int i = 0; i < 10; i++) loadCard("Goldhound", p, game);
            }
            if (p != nova) alternatives.add(loadCard(treasure ? "Omniscience" : "Angelic Chorus", p, game));
        }
        game.getAction().checkStaticAbilities();
        for (Player bot : game.getPlayers()) {
            if (bot == nova) continue;
            Card other = alternatives.stream().filter(c -> c.getController() != bot).findFirst().orElseThrow();
            var removal = forge.ai.ComputerUtilCard.getBestRemovalTargetAI(bot, List.of(test, other));
            var attack = forge.ai.AiAttackController.choosePreferredDefenderPlayer(bot, true);
            if (active && removal != test) throw new AssertionError(name + " missed removal at " + life);
            if (active && !treasure && attack != nova) throw new AssertionError(name + " missed attack at " + life);
            if (!active && name.equals("Test of Endurance") && (removal == test || attack == nova))
                throw new AssertionError("Premature priority below 50");
            if (!active && treasure && removal == test) throw new AssertionError("Only nine Treasures");
        }
        if (!name.equals("Test of Endurance")) return;
        Card counter = loadCard("Counterspell", attacker, game);
        counter = game.getAction().moveTo(ZoneType.Hand, counter, null, null);
        loadReadyCard("Island", attacker, game);
        loadReadyCard("Island", attacker, game);
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1, nova);
        var spell = game.getAction().moveTo(ZoneType.Stack, test, null, null).getFirstSpellAbility();
        spell.setActivatingPlayer(nova);
        game.getStack().add(spell);
        var response = counter.getFirstSpellAbility();
        response.setActivatingPlayer(attacker);
        var decision = new forge.ai.ability.CounterAi().canPlayWithSubs(attacker, response);
        if (decision.decision() != forge.ai.AiPlayDecision.WillPlay || !response.getTargets().contains(spell))
            throw new AssertionError("Counterspell failed: " + decision);
    }
}
