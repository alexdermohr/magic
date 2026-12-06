package forge.harness.common;

import forge.StaticData;
import forge.ai.ComputerUtilCombat;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.combat.Combat;
import forge.game.combat.CombatUtil;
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

public final class CommanderBlockThreatProbe {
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

    private static void runLifeProtection(int seats, String protection, String mode) {
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < seats; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setAiWorkLimit(20000);
        Game game = new Game(players, rules, new Match(rules, players, "LifeProtectionThreatProbe"));
        game.setAge(GameStage.Play);
        Player attacker = game.getPlayers().get(0);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_BLOCKERS, attacker);
        game.getPhaseHandler().onStackResolved();
        Combat combat = new Combat(attacker);
        game.getPhaseHandler().setCombat(combat);
        Player defender = (Player) combat.getDefenders().get(0);
        Card creature = loadReadyCard(mode.startsWith("poison") ? "Glistener Elf" : "Isamaru, Hound of Konda", attacker, game);
        Card blocker = loadReadyCard("Memnite", defender, game);
        if (protection.equals("worship")) loadReadyCard("Worship", defender, game);
        if (protection.equals("wurm")) loadReadyCard("Elderscale Wurm", defender, game).setTapped(true);
        if (protection.equals("angel")) loadReadyCard("Platinum Angel", defender, game).setTapped(true);
        if (mode.equals("lethal") || mode.equals("lethal-no-block") || mode.equals("nonlethal")) {
            attacker.addCommander(creature);
            defender.addCommanderDamage(creature, mode.equals("nonlethal") ? 10 : 20);
        }
        if (mode.equals("poison-lethal")) defender.setPoisonCounters(9, attacker);
        if (mode.equals("poison-danger")) defender.setPoisonCounters(7, attacker);
        if (mode.equals("poison-safe")) defender.setPoisonCounters(1, attacker);
        if (mode.equals("lethal-no-block")) blocker.setTapped(true);
        game.getAction().checkStaticAbilities();
        combat.addAttacker(creature, defender);
        if (!CombatUtil.canBlock(creature, blocker, combat) && !mode.equals("lethal-no-block"))
            throw new AssertionError("block not legal " + protection + " " + mode);
        if (protection.equals("angel") != defender.cantLose()) throw new AssertionError("cannot lose fixture");
        boolean danger = ComputerUtilCombat.lifeInDanger(defender, combat);
        boolean serious = ComputerUtilCombat.lifeInSeriousDanger(defender, combat);
        boolean threat = !ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).isEmpty();
        if (mode.startsWith("lethal") && !threat) throw new AssertionError("commander fixture");
        int poison = ComputerUtilCombat.resultingPoison(defender, combat);
        if (mode.equals("poison-lethal") && poison != 10) throw new AssertionError("poison fixture " + poison);
        defender.getController().declareBlockers(defender, combat);
        String error = CombatUtil.validateBlocks(combat, defender);
        if (error != null) throw new AssertionError("illegal native block " + error);
        int blocks = combat.getBlockers(creature).size();
        boolean remaining = ComputerUtilCombat.lifeInSeriousDanger(defender, combat);
        boolean expectedDanger = !protection.equals("angel") &&
                (mode.startsWith("lethal") || mode.equals("poison-lethal") || mode.equals("poison-danger"));
        boolean expectedSerious = !protection.equals("angel") &&
                (mode.startsWith("lethal") || mode.equals("poison-lethal"));
        if (danger != expectedDanger || serious != expectedSerious)
            throw new AssertionError("incorrect threat " + protection + " " + mode);
        if (expectedDanger && !mode.equals("lethal-no-block") && blocks != 1)
            throw new AssertionError("missed block " + protection + " " + mode);
        if (mode.equals("lethal-no-block") && blocks != 0)
            throw new AssertionError("illegal tapped block");
        if (expectedSerious && !mode.equals("lethal-no-block") && remaining)
            throw new AssertionError("preventable loss");
        if (protection.equals("angel") && blocks != 0)
            throw new AssertionError("unnecessary block under cannot lose");
        System.out.println("LIFE_PROTECTION " + seats + " " + protection + " " + mode
            + " danger=" + danger + " serious=" + serious + " threat=" + threat + " poison=" + poison
            + " blocks=" + blocks + " remaining=" + remaining + " legal=true");
    }

    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args.length > 0 ? args[0] : "forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            players.add(new RegisteredPlayer(new Deck()).setPlayer(
                new LobbyPlayerAi("player-" + i, null)));
        }
        GameRules rules = new GameRules(GameType.Commander);
        Game game = new Game(players, rules, new Match(rules, players, "CommanderBlockThreatProbe"));
        game.setAge(GameStage.Play);
        Player attacker = game.getPlayers().get(0);
        Player defender = game.getPlayers().get(1);
        game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_BLOCKERS, attacker);
        game.getPhaseHandler().onStackResolved();
        attacker.setStartingLife(40);
        defender.setStartingLife(40);

        Card commander = loadCard("Isamaru, Hound of Konda", attacker, game);
        attacker.addCommander(commander);
        Card blocker = loadCard("Memnite", defender, game);
        defender.addCommanderDamage(commander, 20);
        if (rules.getCommanderDamageToLose() != 21) {
            throw new AssertionError("Unexpected commander damage threshold");
        }
        Combat combat = new Combat(attacker);
        combat.addAttacker(commander, defender);
        if (!combat.getAttackers().contains(commander)) {
            throw new AssertionError("Commander was not added as an attacker");
        }
        int unblocked = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).size();
        combat.addBlocker(commander, blocker);
        if (combat.getBlockers(commander).isEmpty()) {
            throw new AssertionError("Block assignment missing");
        }
        int assigned = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).size();
        combat.setBlocked(commander, true);
        int blocked = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).size();
        int danger = ComputerUtilCombat.lifeInDanger(defender, combat) ? 1 : 0;
        int serious = ComputerUtilCombat.lifeInSeriousDanger(defender, combat) ? 1 : 0;
        commander.addIntrinsicKeyword("Trample");
        int trample = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).size();
        Card secondBlocker = loadCard("Memnite", defender, game);
        combat.addBlocker(commander, secondBlocker);
        int shielded = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).size();
        Combat tallBlock = new Combat(attacker);
        tallBlock.addAttacker(commander, defender);
        Card tallBlocker = loadCard("Wall of Omens", defender, game);
        if (tallBlocker.getNetToughness() <= commander.getNetCombatDamage()) {
            throw new AssertionError("Tall blocker not taller than attacker");
        }
        tallBlock.addBlocker(commander, tallBlocker);
        tallBlock.setBlocked(commander, true);
        int tallShield = ComputerUtilCombat.getLifeThreateningCommanders(defender, tallBlock).size();
        commander.addIntrinsicKeyword("Deathtouch");
        int deathtouchTrample = ComputerUtilCombat.getLifeThreateningCommanders(defender, tallBlock).size();
        Card mandatoryCommander = loadCard("Isamaru, Hound of Konda", attacker, game);
        attacker.addCommander(mandatoryCommander);
        defender.addCommanderDamage(mandatoryCommander, 20);
        mandatoryCommander.addStaticAbility("Mode$ AssignCombatDamageAsUnblocked | ValidCard$ Card.Self");
        Combat mandatoryCombat = new Combat(attacker);
        mandatoryCombat.addAttacker(mandatoryCommander, defender);
        mandatoryCombat.addBlocker(mandatoryCommander, loadCard("Memnite", defender, game));
        mandatoryCombat.setBlocked(mandatoryCommander, true);
        int mandatoryAsUnblocked = ComputerUtilCombat.getLifeThreateningCommanders(defender, mandatoryCombat).size();

        Card optionalCommander = loadCard("Thorn Elemental", attacker, game);
        attacker.addCommander(optionalCommander);
        defender.addCommanderDamage(optionalCommander, 20);
        Combat optionalCombat = new Combat(attacker);
        optionalCombat.addAttacker(optionalCommander, defender);
        optionalCombat.addBlocker(optionalCommander, loadCard("Memnite", defender, game));
        optionalCombat.setBlocked(optionalCommander, true);
        int optionalAsUnblocked = ComputerUtilCombat.getLifeThreateningCommanders(defender, optionalCombat).size();
        System.out.println("COMMANDER_BLOCK_THREAT unblocked=" + unblocked
            + " assigned=" + assigned + " blocked=" + blocked
            + " danger=" + danger + " serious=" + serious + " trample=" + trample
            + " shielded=" + shielded
            + " tallShield=" + tallShield + " deathtouchTrample=" + deathtouchTrample
            + " mandatoryAsUnblocked=" + mandatoryAsUnblocked
            + " optionalAsUnblocked=" + optionalAsUnblocked);
        for (int seats : List.of(2, 3, 4))
            for (String p : List.of("none", "worship", "wurm", "angel"))
                for (String m : List.of("lethal", "lethal-no-block", "nonlethal", "poison-lethal", "poison-danger", "poison-safe", "ordinary"))
                    runLifeProtection(seats, p, m);
        System.out.println("LIFE_PROTECTION_BLOCK_PROBE 84/84");
        System.exit(0);
    }
}