package forge.harness.host;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.card.CardStateName;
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
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.harness.common.HeadlessGuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.util.List;
import java.util.Objects;

public final class InteractiveSnapshotExtractorTest {
    private InteractiveSnapshotExtractorTest() {}

    public static void main(final String[] args) {
        assertFaceIndex(CardStateName.Backside, CardStateName.Original, 1);
        assertFaceIndex(null, CardStateName.Backside, 1);
        assertFaceIndex(CardStateName.Original, CardStateName.Backside, 0);
        assertFaceIndex(null, CardStateName.Original, 0);
        GuiBase.setInterface(new HeadlessGuiBase(args.length > 0 ? args[0] : "forge/forge-gui/"));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        manaPreviewDoesNotChangeSpellAbility();
    }

    private static void manaPreviewDoesNotChangeSpellAbility() {
        final List<RegisteredPlayer> players = List.of(
                new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("p1", null)),
                new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("p2", null)));
        final GameRules rules = new GameRules(GameType.Constructed);
        final Game game = new Game(players, rules, new Match(rules, players, "Mana preview"));
        final Player player = game.getPlayers().get(0);
        game.setAge(GameStage.Play);
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1, player);
        addCard("Sphere of Resistance", player, ZoneType.Battlefield);
        final Card spirit = addCard("Benevolent River Spirit", player, ZoneType.Hand);
        final SpellAbility ability = spirit.getFirstSpellAbility();
        for (int i = 0; i < 2; i++) {
            assertEquals("{6}{U}{U}", InteractiveSnapshotExtractor.cardDto(game, spirit, true, player).effectiveManaCost);
            assertEquals(null, ability.getMaxWaterbend());
            assertEquals(null, ability.getActivatingPlayer());
        }
        ability.setActivatingPlayer(player);
        assertEquals("{6}{U}{U}", InteractiveSnapshotExtractor.cardDto(game, spirit, true, player).effectiveManaCost);
        assertEquals(null, ability.getMaxWaterbend());
        assertEquals(player, ability.getActivatingPlayer());
    }

    private static Card addCard(final String name, final Player owner, final ZoneType zone) {
        StaticData.instance().attemptToLoadCard(name);
        final Card card = Card.fromPaperCard(FModel.getMagicDb().getCommonCards().getCard(name), owner);
        card.setGameTimestamp(owner.getGame().getNextTimestamp());
        owner.getZone(zone).add(card);
        return card;
    }

    private static void assertEquals(final Object expected, final Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("expected " + expected + " but got " + actual);
        }
    }

    private static void assertFaceIndex(
            final CardStateName abilityState,
            final CardStateName sourceState,
            final int expected
    ) {
        final int actual = InteractiveSnapshotExtractor.stackFaceIndex(abilityState, sourceState);
        if (actual != expected) {
            throw new AssertionError("expected " + expected + " but got " + actual);
        }
    }
}
