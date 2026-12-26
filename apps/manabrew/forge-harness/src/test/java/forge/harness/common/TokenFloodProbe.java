package forge.harness.common;

import forge.ai.AiPlayDecision;
import forge.ai.PlayerControllerAi;
import forge.ai.ability.TokenAi;
import forge.game.Game;
import forge.game.ability.AbilityUtils;
import forge.game.card.Card;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

/** The AI keeps doubling its Squirrels until it has enough, and never into the runaway cap. */
public final class TokenFloodProbe {
    private static int fill(final String doubler) {
        final Game game = EtbReplacementProbe.game();
        Game.setRunawayTokensPerEffectCap(0);
        final Player ai = game.getPlayers().get(0);
        final Card girl = EtbReplacementProbe.load(game, 0, "The Unbeatable Squirrel Girl", ZoneType.Battlefield);
        if (doubler != null) {
            EtbReplacementProbe.load(game, 0, doubler, ZoneType.Battlefield);
        }
        for (int i = 0; i < 8; i++) {
            EtbReplacementProbe.load(game, 0, "Forest", ZoneType.Battlefield);
        }
        EtbReplacementProbe.prepare(game);
        game.getStack().unfreezeStack();
        game.getPhaseHandler().devModeSet(PhaseType.END_OF_TURN, game.getPlayers().get(3));
        game.getPhaseHandler().setPriority(ai);
        final SpellAbility doubling = girl.getSpellAbilities().stream().filter(SpellAbility::isActivatedAbility)
                .findFirst().orElseThrow();
        for (int round = 0; round < 20; round++) {
            boolean wants = false;
            for (int trial = 0; trial < 30 && !wants; trial++) {
                doubling.setActivatingPlayer(ai);
                wants = ((PlayerControllerAi) ai.getController()).getAi().canPlaySa(doubling) == AiPlayDecision.WillPlay;
            }
            if (!wants) {
                return ai.getTokensInPlay().size();
            }
            final SpellAbility activation = doubling.copy(ai);
            activation.setActivatingPlayer(ai);
            AbilityUtils.resolve(activation);
            game.getAction().checkStateEffects(true);
            EtbReplacementProbe.require(!game.isGameOver(), "the AI ran into the cap with " + doubler);
        }
        throw new AssertionError("the AI never stopped with " + doubler);
    }

    public static void main(final String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        for (final String doubler : new String[] {null, "Doubling Season"}) {
            final int tokens = fill(doubler);
            System.out.println("TOKEN_FLOOD doubler=" + doubler + " tokens=" + tokens);
            EtbReplacementProbe.require(tokens > 20 && tokens <= TokenAi.ENOUGH_TOKENS, "stopped at " + tokens);
        }
        System.exit(0);
    }
}
