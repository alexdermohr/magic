package forge.harness.common;

import forge.StaticData;
import forge.ai.AiAttackController;
import forge.ai.ComputerUtil;
import forge.ai.ComputerUtilCombat;
import forge.ai.LobbyPlayerAi;
import forge.ai.PlayerControllerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.card.Card;
import forge.game.card.CounterType;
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
import java.util.Objects;
import java.util.Random;

public final class CommanderLethalAttackProbe {
    private static Card load(String name, Player owner, Game game) {
        IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
        if (paper == null) {
            StaticData.instance().attemptToLoadCard(name);
            paper = FModel.getMagicDb().getCommonCards().getCard(name);
        }
        if (paper == null) throw new AssertionError(name);
        Card card = Card.fromPaperCard(paper, owner);
        card.setGameTimestamp(game.getNextTimestamp());
        owner.getZone(ZoneType.Battlefield).add(card);
        card.setSickness(false);
        return card;
    }

    private static void run(String mode, boolean candidate, int seats) throws Exception {
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < seats; i++) {
            players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        }
        GameType variant = (mode.equals("noncommander") || mode.equals("multiple-noncommander")) ? GameType.Brawl : GameType.Commander;
        GameRules rules = new GameRules(variant);
        rules.addAppliedVariant(variant);
        rules.setAiWorkLimit(20000);
        Game game = new Game(players, rules, new Match(rules, players, "CommanderLethalAttackProbe"));
        game.setAge(GameStage.Play);
        Player ai = game.getPlayers().get(0);
        Player wounded = game.getPlayers().get(1);
        Player other = game.getPlayers().get(2);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_ATTACKERS, ai);
        game.getPhaseHandler().onStackResolved();
        Card cmd = load("Isamaru, Hound of Konda", ai, game);
        ai.addCommander(cmd);
        boolean doubleStrike = mode.contains("double-strike");
        boolean firstStrike = mode.contains("first-strike");
        int prior = mode.equals("insufficient") || mode.equals("multiple-insufficient") || mode.equals("partner") ? 10
                : doubleStrike || firstStrike ? (mode.endsWith("-short") ? 16 : 18) : 20;
        wounded.addCommanderDamage(cmd, prior);
        if (doubleStrike || firstStrike) {
            cmd.addIntrinsicKeyword(doubleStrike ? "Double Strike" : "First Strike");
            if (doubleStrike != cmd.hasDoubleStrike() || firstStrike != cmd.hasFirstStrike())
                throw new AssertionError("keyword fixture " + mode);
        }
        Card ordinary = mode.startsWith("multiple") ? load("Grizzly Bears", ai, game) : null;
        Card pw = load("Jace, the Mind Sculptor", other, game);
        pw.setCounters(CounterType.getType("LOYALTY"), 3);
        switch (mode) {
            case "tapped" -> {
                cmd.setTapped(true);
                ordinary = load("Grizzly Bears", ai, game);
                other.setLife(2, null);
                other.getZone(ZoneType.Battlefield).remove(pw);
            }
            case "blocked", "multiple-blocked", "double-strike-blocked", "multiple-double-strike-blocked" -> load("Grizzly Bears", wounded, game);
            case "sick" -> cmd.setSickness(true);
            case "tax", "multiple-tax" -> load("Propaganda", wounded, game);
            case "protected", "multiple-protected" -> wounded.addChangedKeywords(List.of("Protection:Card"),
                List.of(), game.getNextTimestamp(), 0);
            case "noattacks", "multiple-noattacks" -> load("Crawlspace", wounded, game).addStaticAbility(
                "Mode$ AttackRestrict | MaxAttackers$ 0 | ValidDefender$ You");
            case "multiple" -> { }
            case "multiple-life-lethal" -> {
                other.setLife(2, null);
                other.getZone(ZoneType.Battlefield).remove(pw);
            }
            case "multiple-fog" -> load("Spore Frog", other, game);
            case "multiple-hidden-fog" -> {
                load("Forest", wounded, game);
                Card hidden = load("Fog", wounded, game);
                wounded.getZone(ZoneType.Battlefield).remove(hidden);
                wounded.getZone(ZoneType.Hand).add(hidden);
            }
            case "multiple-prevented", "double-strike-prevented", "multiple-double-strike-prevented" -> load("Glacial Chasm", wounded, game);
            case "partner" -> {
                Card second = load("Rograkh, Son of Rohgahh", ai, game);
                ai.addCommander(second);
                wounded.addCommanderDamage(second, 10);
                second.setTapped(true);
            }
            case "command" -> {
                ai.getZone(ZoneType.Battlefield).remove(cmd);
                ai.getZone(ZoneType.Command).add(cmd);
            }
            case "stolen" -> {
                ai.getZone(ZoneType.Battlefield).remove(cmd);
                cmd.setController(other, game.getNextTimestamp());
                other.getZone(ZoneType.Battlefield).add(cmd);
            }
            case "noloss", "multiple-noloss" -> load("Platinum Angel", wounded, game).setTapped(true);
            default -> { }
        }
        Combat combat = new Combat(ai);
        game.getPhaseHandler().setCombat(combat);
        if ((mode.equals("tax") || mode.equals("multiple-tax")) && CombatUtil.getAttackCost(game, cmd, wounded) == null)
            throw new AssertionError("tax fixture");
        if ((mode.equals("protected") || mode.equals("multiple-protected")) && !AiAttackController.isDamageProtected(wounded, cmd))
            throw new AssertionError("protection fixture");
        if ((mode.equals("noattacks") || mode.equals("multiple-noattacks")) && !Integer.valueOf(0).equals(
                combat.getAttackConstraints().getGlobalRestrictions().getDefenderMax().get(wounded)))
            throw new AssertionError("restriction fixture");
        if ((mode.equals("blocked") || mode.equals("multiple-blocked")) && !CombatUtil.canBeBlocked(cmd,
                AiAttackController.getOpponentCreatures(wounded), combat))
            throw new AssertionError("block fixture");
        if (mode.equals("stolen") && (!cmd.getController().equals(other) || ai.getCreaturesInPlay().contains(cmd)))
            throw new AssertionError("control fixture");
        if ((mode.equals("noloss") || mode.equals("multiple-noloss")) && !wounded.cantLose())
            throw new AssertionError("cannot lose fixture");

        if (mode.equals("multiple-fog") && !ComputerUtil.hasAFogEffect(other, ai, true))
            throw new AssertionError("public fog fixture");
        if (mode.equals("multiple-hidden-fog") &&
                (ComputerUtil.hasAFogEffect(wounded, ai, true) || !ComputerUtil.hasAFogEffect(wounded, ai, false)))
            throw new AssertionError("hidden fog fixture");
        if (mode.equals("multiple-prevented") &&
                ComputerUtilCombat.damageIfUnblocked(cmd, wounded, null, true) != 0)
            throw new AssertionError("prevented damage fixture");

        if (doubleStrike && ComputerUtilCombat.getAttack(cmd) != 4)
            throw new AssertionError("double strike damage fixture");
        if (firstStrike && ComputerUtilCombat.getAttack(cmd) != 2)
            throw new AssertionError("first strike damage fixture");
        if (mode.contains("double-strike-blocked") && !CombatUtil.canBeBlocked(cmd,
                AiAttackController.getOpponentCreatures(wounded), combat))
            throw new AssertionError("double strike block fixture");
        if (mode.contains("double-strike-prevented") && ComputerUtilCombat.damageIfUnblocked(cmd, wounded, null, true) != 0)
            throw new AssertionError("double strike prevention fixture");

        if (candidate) {
            var method = AiAttackController.class.getDeclaredMethod("findCommanderLethalDefender", Combat.class);
            method.setAccessible(true);
            var result = method.invoke(new AiAttackController(ai), combat);
            if (!Objects.equals(result, (mode.equals("ready") || mode.equals("double-strike")) ? wounded : null))
                throw new AssertionError("guard " + mode + " got " + result);
            if (mode.equals("ready") &&
                    (method.invoke(new AiAttackController(ai, cmd), combat) != null
                    || method.invoke(new AiAttackController(ai, true), combat) != null
                    || method.invoke(new AiAttackController(ai), new Combat(ai)) != null))
                throw new AssertionError("prediction guard");
        }

        ((PlayerControllerAi) ai.getController()).getAi().declareAttackers(ai, combat);
        if (!CombatUtil.validateAttackers(combat)) throw new AssertionError("invalid combat " + mode);
        var target = combat.getDefenderByAttacker(cmd);
        var otherTarget = ordinary == null ? null : combat.getDefenderByAttacker(ordinary);
        if (candidate && (mode.equals("ready") || mode.equals("multiple") || mode.equals("multiple-hidden-fog")
                || mode.equals("double-strike") || mode.equals("multiple-double-strike")) && !wounded.equals(target))
            throw new AssertionError("full AI controller missed lethal " + target);
        if (candidate && (mode.equals("multiple") || mode.equals("multiple-hidden-fog")) && !pw.equals(otherTarget))
            throw new AssertionError("unrelated attacker changed " + otherTarget);
        if (candidate && mode.equals("multiple-double-strike") && !other.equals(otherTarget))
            throw new AssertionError("unrelated double-strike attacker changed " + otherTarget);
        if (candidate && (mode.endsWith("-short") || mode.contains("first-strike") || mode.contains("double-strike-blocked")
                || mode.contains("double-strike-prevented")) && wounded.equals(target))
            throw new AssertionError("incorrect double-strike lethal " + mode);
        if (mode.equals("tapped") && !other.equals(otherTarget))
            throw new AssertionError("ordinary lethal regressed " + otherTarget);
        System.out.println("FULL_AI " + seats + " " + mode + " cmd=" + target
            + " ordinary=" + otherTarget + " legal=true");
    }

    public static void main(String[] args) throws Exception {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        boolean candidate = args.length < 2 || Boolean.parseBoolean(args[1]);
        for (int seats : List.of(3, 4)) {
            for (String mode : List.of("ready", "tapped", "blocked", "sick", "tax", "protected",
                    "noattacks", "multiple", "insufficient", "partner", "command", "stolen",
                    "noloss", "noncommander", "multiple-blocked", "multiple-tax", "multiple-protected",
                    "multiple-noattacks", "multiple-noloss", "multiple-insufficient", "multiple-noncommander",
                    "multiple-fog", "multiple-hidden-fog", "multiple-prevented", "multiple-life-lethal",
                    "double-strike", "multiple-double-strike", "double-strike-short", "multiple-double-strike-short",
                    "first-strike", "multiple-first-strike", "double-strike-blocked", "multiple-double-strike-blocked",
                    "double-strike-prevented", "multiple-double-strike-prevented")) {
                run(mode, candidate, seats);
            }
        }
        System.out.println("COMMANDER_LETHAL_ATTACK_PROBE 70/70");
        System.exit(0);
    }
}
