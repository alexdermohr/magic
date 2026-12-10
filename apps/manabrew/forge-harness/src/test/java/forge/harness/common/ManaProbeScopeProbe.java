package forge.harness.common;

import forge.game.Game;
import forge.game.ability.AbilityKey;
import forge.game.card.Card;
import forge.game.card.CounterEnumType;
import forge.game.replacement.ReplacementEffect;
import forge.game.replacement.ReplacementHandler;
import forge.game.replacement.ReplacementLayer;
import forge.game.replacement.ReplacementType;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;

import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;

public final class ManaProbeScopeProbe {
    private static int checks;

    private static void require(boolean value, String what) {
        if (!value) {
            throw new AssertionError(what);
        }
        checks++;
    }

    // The Forge harness is compiled before its overlays are applied on WebImage.
    // Reflection keeps this acceptance probe compilable against unpatched Forge.
    private static AutoCloseable scope(ReplacementHandler handler) throws ReflectiveOperationException {
        return (AutoCloseable) handler.getClass().getMethod("beginManaProbeScope").invoke(handler);
    }

    private static long field(AutoCloseable scope, String name) throws ReflectiveOperationException {
        Field field = scope.getClass().getDeclaredField(name);
        field.setAccessible(true);
        return ((Number) field.get(scope)).longValue();
    }

    private static long revision(AutoCloseable scope) throws ReflectiveOperationException {
        return field(scope, "revision");
    }

    private static boolean tapProof(AutoCloseable scope) throws ReflectiveOperationException {
        return (field(scope, "absentModes") & 1) != 0;
    }

    private static Map<AbilityKey, Object> params(Card card, SpellAbility ability) {
        Map<AbilityKey, Object> params = AbilityKey.mapFromAffected(card);
        params.put(AbilityKey.Player, card.getController());
        params.put(AbilityKey.Activator, card.getController());
        params.put(AbilityKey.AbilityMana, ability);
        params.put(AbilityKey.Mana, "G");
        params.put(AbilityKey.IsCombat, false);
        return params;
    }

    private static void proveTap(ReplacementHandler handler, AutoCloseable scope,
                                 Map<AbilityKey, Object> p, Map<AbilityKey, Object> q) throws Exception {
        require(!handler.cantHappenCheck(ReplacementType.Tap, p) && tapProof(scope), "native absence proof");
        long old = revision(scope);
        require(!handler.cantHappenCheck(ReplacementType.Tap, q) && tapProof(scope)
                && revision(scope) == old, "reuse across different affected card");
    }

    private static void rules() throws Exception {
        Game game = EtbReplacementProbe.game();
        Card forest = EtbReplacementProbe.load(game, 0, "Forest", ZoneType.Battlefield);
        Card other = EtbReplacementProbe.load(game, 0, "Forest", ZoneType.Battlefield);
        SpellAbility mana = forest.getManaAbilities().get(0);
        mana.setActivatingPlayer(forest.getController());
        var p = params(forest, mana);
        var q = params(other, mana);
        var handler = game.getReplacementHandler();

        try (var scope = scope(handler)) {
            proveTap(handler, scope, p, q);
            ReplacementEffect replacement = ReplacementHandler.parseReplacement(
                    "Event$ Tap | Layer$ CantHappen | ValidCard$ Card.Self | ActiveZones$ Battlefield | Description$ Probe",
                    forest, false);
            long timestamp = game.getNextTimestamp(), id = 123456;
            forest.addChangedCardTraits(null, null, List.of(replacement), null, null, timestamp, id, false);
            require(!handler.cantHappenCheck(ReplacementType.Tap, q) && !tapProof(scope),
                    "non-applicable effect is not structural absence");
            require(handler.cantHappenCheck(ReplacementType.Tap, p), "same effect applies to another card");
            require(!tapProof(scope), "do not cache target legality");
            forest.removeChangedCardTraits(timestamp, id);
            proveTap(handler, scope, p, q);

            long old = revision(scope);
            game.getTracker().holdChangeVersion();
            try {
                require(!handler.cantHappenCheck(ReplacementType.Tap, p) && revision(scope) == old,
                        "held tracker falls back");
            } finally {
                game.getTracker().releaseChangeVersion();
            }
            proveTap(handler, scope, p, q);
            require(revision(scope) > old, "hold boundary invalidates proof");

            old = revision(scope);
            game.getTracker().freeze();
            game.getTracker().unfreeze();
            proveTap(handler, scope, p, q);
            require(revision(scope) > old, "unobserved freeze invalidates proof");

            old = revision(scope);
            game.getAction().checkStaticAbilities();
            proveTap(handler, scope, p, q);
            require(revision(scope) > old, "static pass invalidates proof");

            old = revision(scope);
            try (var nested = scope(handler)) {
                require(!tapProof(nested), "nested scope begins without proof");
                proveTap(handler, nested, p, q);
            }
            require(!tapProof(scope) && revision(scope) > old, "nested close invalidates parent");
            proveTap(handler, scope, p, q);

            require(handler.getReplacementList(ReplacementType.Untap, p, ReplacementLayer.Other).isEmpty(),
                    "no untap replacement");
            require(handler.getReplacementList(ReplacementType.Untap, p, ReplacementLayer.Other).isEmpty(),
                    "repeated untap");
            forest.setCounters(CounterEnumType.STUN, 1);
            require(handler.getReplacementList(ReplacementType.Untap, p, ReplacementLayer.Other).size() == 1,
                    "new stun rule-generated replacement");
            forest.setCounters(CounterEnumType.STUN, 0);
            require(handler.getReplacementList(ReplacementType.Untap, p, ReplacementLayer.Other).isEmpty(),
                    "stun removed");

            require(handler.getReplacementList(ReplacementType.ProduceMana, p, ReplacementLayer.Other).isEmpty(),
                    "no mana replacement");
            require(handler.getReplacementList(ReplacementType.ProduceMana, p, ReplacementLayer.Other).isEmpty(),
                    "repeated mana production probe");
            Card reflection = EtbReplacementProbe.load(game, 0, "Mana Reflection", ZoneType.Battlefield);
            game.getAction().checkStaticAbilities();
            var effects = handler.getReplacementList(ReplacementType.ProduceMana, p, ReplacementLayer.Other);
            require(effects.size() == 1 && effects.get(0).getHostCard() == reflection,
                    "real mana multiplier after absence proof");
        }
        require(!handler.cantHappenCheck(ReplacementType.Tap, p), "scope closed");
        try (var next = scope(handler)) {
            require(!tapProof(next), "no proof retained across queries");
        }
    }

    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        try {
            rules();
        } catch (Throwable t) {
            t.printStackTrace();
            System.exit(1);
        }
        System.out.println("MANA_SCOPE_RULES_PASS " + checks);
        System.exit(0);
    }
}
