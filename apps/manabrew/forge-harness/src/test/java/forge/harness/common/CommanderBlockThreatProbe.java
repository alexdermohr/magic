package forge.harness.common;

import forge.StaticData;
import forge.ai.ComputerUtilCombat;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameEntity;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.combat.CombatUtil;
import forge.game.staticability.StaticAbilityBlockRestrict;
import forge.util.MyRandom;
import forge.game.combat.Combat;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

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

    private static Card loadMultiplayerCard(String name, Player owner, Game game) {
        Card card = loadCard(name, owner, game);
        card.setSickness(false);
        return card;
    }

    private static void runMultiplayer(int seats, boolean later, String mode, boolean fixed) {
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < seats; i++) {
            players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        }
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setAiWorkLimit(20000);
        Game game = new Game(players, rules, new Match(rules, players, "CommanderMultiplayerBlockProbe"));
        game.setAge(GameStage.Play);
        Player attacker = game.getPlayers().get(0);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_BLOCKERS, attacker);
        game.getPhaseHandler().onStackResolved();
        Combat initial = new Combat(attacker);
        List<Player> opponents = new ArrayList<>();
        for (GameEntity target : initial.getDefenders()) {
            if (target instanceof Player p) opponents.add(p);
        }
        if (opponents.size() != seats - 1) throw new AssertionError("defender cohort");
        Player defender = opponents.get(later ? opponents.size() - 1 : 0);
        Player other = opponents.get(later ? 0 : opponents.size() - 1);
        Card cmd = loadMultiplayerCard("Isamaru, Hound of Konda", attacker, game);
        attacker.addCommander(cmd);
        Card ordinary = loadMultiplayerCard("Grizzly Bears", attacker, game);
        Card blocker = loadMultiplayerCard("Memnite", defender, game);
        boolean lethal = !mode.equals("nonlethal");
        defender.addCommanderDamage(cmd, lethal ? 20 : 10);
        if (mode.equals("global-limit")) {
            loadMultiplayerCard("Mirri, Weatherlight Duelist", attacker, game).addStaticAbility(
              "Mode$ BlockRestrict | MaxBlockers$ 1 | ValidDefender$ Opponent");
            loadMultiplayerCard("Wall of Omens", defender, game);
        }
        if (mode.equals("no-blocker")) blocker.setTapped(true);
        Combat combat = new Combat(attacker);
        game.getPhaseHandler().setCombat(combat);
        combat.addAttacker(cmd, defender);
        if (mode.equals("split") || mode.equals("nonlethal")) combat.addAttacker(ordinary, other);
        if (mode.equals("global-limit")) combat.addAttacker(ordinary, defender);
        if (!combat.getDefenderByAttacker(cmd).equals(defender)) throw new AssertionError("attacker");
        if (combat.getDefenders().get(0).equals(defender) == later) throw new AssertionError("wrong fixture order");
        if (mode.equals("global-limit") && StaticAbilityBlockRestrict.blockRestrictNum(defender) != 1)
            throw new AssertionError("missing global limit");
        if (ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).contains(cmd) != lethal)
            throw new AssertionError("missing commander threat");
        defender.getController().declareBlockers(defender, combat);
        String error = CombatUtil.validateBlocks(combat, defender);
        int blocks = combat.getBlockers(cmd).size();
        int otherBlocks = combat.getBlockers(ordinary).size();
        boolean remaining = ComputerUtilCombat.getLifeThreateningCommanders(defender, combat).contains(cmd);
        if (error != null) throw new AssertionError("illegal native block: " + error);
        if (fixed && lethal && !mode.equals("no-blocker") && (blocks == 0 || remaining))
            throw new AssertionError("missed preventable commander lethal");
        if (mode.equals("no-blocker") && blocks != 0) throw new AssertionError("tapped blocker");
        if ((mode.equals("split") || mode.equals("nonlethal")) && otherBlocks != 0)
            throw new AssertionError("blocked attack against unrelated player");
        if (mode.equals("global-limit") && blocks+otherBlocks>1) throw new AssertionError("global block cap");
        System.out.println("FULL_BLOCK " + seats + " " + (later ? "later" : "first") + " " + mode
            + " cmd=" + blocks + " other=" + otherBlocks + " threat=" + remaining + " legal=true");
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
        // Default build gate checks the corrected path. The diagnostic runner also compares
        // the unmodified upstream implementation without asserting the intended improvement.
        boolean fixed = args.length < 2 || Boolean.parseBoolean(args[1]);
        for (String mode : List.of("solo", "global-limit", "no-blocker")) {
            runMultiplayer(2, false, mode, fixed);
        }
        for (int seats : List.of(3, 4))
            for (boolean later : List.of(false, true))
                for (String mode : List.of("solo", "split", "global-limit", "nonlethal", "no-blocker"))
                    runMultiplayer(seats, later, mode, fixed);
        System.out.println("COMMANDER_MULTIPLAYER_BLOCK_PROBE 23/23");
        System.exit(0);
    }
}
