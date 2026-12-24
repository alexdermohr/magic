package forge.harness.common;

import forge.ai.PlayerControllerAi;
import forge.game.Game;
import forge.game.GameObject;
import forge.game.card.Card;
import forge.game.combat.Combat;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import forge.util.MyRandom;

import java.util.List;
import java.util.Random;
import java.util.function.Function;

/** Marvo holds Arcane Denial while one opponent's removal is on the stack. */
public final class CounterRivalProbe {
    private static final int DOT = 0;
    private static final int TEYSA = 1;
    private static final int MARVO = 2;
    private static final int MAGAR = 3;
    private static final int TRIALS = 40;
    private static int failed;

    private static final class Table {
        final Game game = EtbReplacementProbe.game();
        final Card[] creature = new Card[4];

        Table() {
            final int[] life = {5, 7, 10, 59};
            for (int seat = 0; seat < 4; seat++) {
                player(seat).setLife(life[seat], null);
                creature[seat] = put(seat, "Grizzly Bears", ZoneType.Battlefield);
                for (int i = 0; i < 4; i++) {
                    put(seat, "Island", ZoneType.Battlefield);
                }
                for (int i = 0; i < 30; i++) {
                    put(seat, "Island", ZoneType.Library);
                }
            }
            put(MAGAR, "Serra Angel", ZoneType.Battlefield);
            put(MAGAR, "Serra Angel", ZoneType.Battlefield);
            put(MARVO, "Arcane Denial", ZoneType.Hand);
        }

        Player player(final int seat) {
            return game.getPlayers().get(seat);
        }

        Card put(final int seat, final String name, final ZoneType zone) {
            final Card card = EtbReplacementProbe.load(game, seat, name, zone);
            card.setSickness(false);
            return card;
        }

        void attack(final int from, final int to) {
            game.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_ATTACKERS, player(from));
            final Combat combat = new Combat(player(from));
            combat.addAttacker(creature[from], player(to));
            game.getPhaseHandler().setCombat(combat);
        }

        void cast(final int seat, final String name, final GameObject target) {
            final SpellAbility spell = put(seat, name, ZoneType.Hand).getFirstSpellAbility();
            spell.setActivatingPlayer(player(seat));
            if (target != null) {
                EtbReplacementProbe.require(spell.canTarget(target), name + " cannot target " + target);
                spell.getTargets().add(target);
            }
            spell.setHostCard(game.getAction().moveToStack(spell.getHostCard(), spell));
            game.getStack().add(spell);
            EtbReplacementProbe.require(game.getStack().size() == 1, name + " is not on the stack");
        }

        /** Key to the Side-Door on a face-down creature, resolved by the engine, then the attack. */
        Card sideDoor(final int defender) {
            creature[MAGAR].turnFaceDown(true);
            final Card key = put(MAGAR, "Key to the Side-Door", ZoneType.Battlefield);
            final SpellAbility unblockable = key.getSpellAbilities().stream()
                    .filter(sa -> "MakeUnblockable".equals(sa.getParam("AILogic"))).findFirst().orElseThrow();
            unblockable.setActivatingPlayer(player(MAGAR));
            unblockable.getTargets().add(creature[MAGAR]);
            unblockable.resolve();
            attack(MAGAR, defender);
            return creature[MAGAR];
        }
    }

    private static void run(final String label, final boolean counters, final Function<Table, Void> setup) {
        int countered = 0;
        for (int trial = 0; trial < TRIALS; trial++) {
            final Table table = new Table();
            setup.apply(table);
            table.game.getTriggerHandler().resetActiveTriggers();
            table.game.getAction().checkStaticAbilities();
            table.game.copyLastState();
            table.game.getPhaseHandler().setPriority(table.player(MARVO));
            MyRandom.setRandom(new Random(trial));
            final List<SpellAbility> chosen =
                    ((PlayerControllerAi) table.player(MARVO).getController()).getAi().chooseSpellAbilityToPlay();
            if (chosen != null && !chosen.isEmpty() && "Arcane Denial".equals(chosen.get(0).getHostCard().getName())) {
                countered++;
            }
        }
        final boolean ok = counters ? countered > 0 : countered == 0;
        failed += ok ? 0 : 1;
        System.out.println("COUNTER_RIVAL " + (ok ? "ok " : "FAIL ") + label + " countered=" + countered + "/" + TRIALS);
    }

    public static void main(final String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        for (final int defender : new int[] {DOT, TEYSA, MARVO}) {
            run("side-door-attacker-on-seat-" + defender, false, t -> {
                t.cast(DOT, "Path to Exile", t.sideDoor(defender));
                return null;
            });
        }
        run("burn-at-the-leader", false, t -> {
            t.cast(DOT, "Lightning Bolt", t.player(MAGAR));
            return null;
        });
        run("leader-exiles-what-attacks-the-ai", false, t -> {
            t.attack(TEYSA, MARVO);
            t.cast(MAGAR, "Path to Exile", t.creature[TEYSA]);
            return null;
        });
        run("leader-exiles-from-the-weakest", true, t -> {
            t.cast(MAGAR, "Path to Exile", t.creature[DOT]);
            return null;
        });
        run("own-creature-exiled", true, t -> {
            t.cast(DOT, "Path to Exile", t.creature[MARVO]);
            return null;
        });
        run("burn-at-the-ai", true, t -> {
            t.cast(DOT, "Lightning Bolt", t.player(MARVO));
            return null;
        });
        run("opponent-casts-a-creature", true, t -> {
            t.cast(DOT, "Serra Angel", null);
            return null;
        });
        System.out.println("COUNTER_RIVAL_RESULT failed=" + failed);
        System.exit(failed == 0 ? 0 : 1);
    }
}
