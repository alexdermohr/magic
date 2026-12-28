package forge.harness.common;

import forge.ai.PlayerControllerAi;
import forge.game.Game;
import forge.game.card.Card;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.util.List;
import java.util.stream.Collectors;

/** The AI finishes choosing Blatant Thievery targets when only the first opponent has the best card type. */
public final class ControlGainLoopProbe {
    private static final long LIMIT_MS = 30_000;

    private static void steal(final String first, final String[]... boards) throws InterruptedException {
        final Game game = EtbReplacementProbe.game();
        game.getRules().setAiWorkLimit(20000);
        final Player ai = game.getPlayers().get(0);
        for (int i = 0; i < 7; i++) {
            EtbReplacementProbe.load(game, 0, "Island", ZoneType.Battlefield);
        }
        final Card spell = EtbReplacementProbe.load(game, 0, "Blatant Thievery", ZoneType.Hand);
        for (int seat = 0; seat < boards.length; seat++) {
            for (final String name : boards[seat]) {
                EtbReplacementProbe.load(game, seat + 1, name, ZoneType.Battlefield).setSickness(false);
            }
        }
        game.getAction().checkStaticAbilities();

        final Object[] result = new Object[1];
        final Thread choice = new Thread(() -> {
            try {
                result[0] = ((PlayerControllerAi) ai.getController()).getAi().chooseSpellAbilityToPlay();
            } catch (final Throwable e) {
                result[0] = e;
            }
        });
        choice.setDaemon(true);
        choice.start();
        choice.join(LIMIT_MS);
        EtbReplacementProbe.require(!choice.isAlive(), "the AI is still choosing targets with " + first + " on the first board");
        EtbReplacementProbe.require(result[0] instanceof List<?> plays && plays.size() == 1
                && ((SpellAbility) plays.get(0)).getHostCard() == spell, "the AI did not cast it: " + result[0]);
        final List<Card> targets = List.copyOf(((SpellAbility) ((List<?>) result[0]).get(0)).getTargets().getTargetCards());
        final String names = targets.stream().map(Card::getName).collect(Collectors.joining(", "));
        System.out.println("CONTROL_GAIN_LOOP " + names);
        EtbReplacementProbe.require(targets.size() == 3
                && targets.stream().map(Card::getController).distinct().count() == 3, "not one card per opponent: " + names);
        EtbReplacementProbe.require(names.startsWith(first), "the best card is not first: " + names);
    }

    public static void main(final String[] args) throws InterruptedException {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        final String[] rocks = {"Sol Ring", "Mind Stone"};
        final String[] lands = {"Forest", "Swamp"};
        final String[] enchantments = {"Propaganda", "Rhystic Study"};
        steal("Hill Giant", new String[] {"Hill Giant", "Sol Ring"}, new String[] {"Grizzly Bears"}, rocks);
        steal("Hill Giant", new String[] {"Hill Giant", "Grizzly Bears"}, rocks, lands);
        steal("Chandra Nalaar", new String[] {"Chandra Nalaar", "Jace Beleren"}, rocks, lands);
        steal("Gilded Lotus", new String[] {"Gilded Lotus", "Sol Ring"}, lands, enchantments);
        steal("Wasteland", new String[] {"Wasteland", "Forest"}, enchantments, enchantments);
        System.exit(0);
    }
}
