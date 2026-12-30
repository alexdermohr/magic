package forge.harness.common;

import forge.ai.PlayerControllerAi;
import forge.game.Game;
import forge.game.card.Card;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

/** The AI can describe a modal trigger with a mandatory target before anyone has activated it. */
public final class CharmDescriptionProbe {
    public static void main(final String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        final Game game = EtbReplacementProbe.game();
        for (final String land : new String[] {"Mountain", "Mountain", "Forest", "Forest"}) {
            EtbReplacementProbe.load(game, 0, land, ZoneType.Battlefield);
        }
        final Card card = EtbReplacementProbe.load(game, 0, "Kogla and Yidaro", ZoneType.Hand);
        EtbReplacementProbe.load(game, 1, "Sol Ring", ZoneType.Battlefield);
        EtbReplacementProbe.load(game, 1, "Grizzly Bears", ZoneType.Battlefield);
        game.getAction().checkStaticAbilities();

        ((PlayerControllerAi) game.getPlayers().get(0).getController()).getAi().chooseSpellAbilityToPlay();
        final String text = card.getAbilityText();
        System.out.println("CHARM_DESCRIPTION " + text.replace('\n', ' '));
        EtbReplacementProbe.require(text.contains("gains trample and haste") && text.contains("fights target creature"),
                "a mode is missing: " + text);
        System.exit(0);
    }
}
