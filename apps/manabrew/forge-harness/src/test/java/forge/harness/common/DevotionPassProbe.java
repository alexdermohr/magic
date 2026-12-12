package forge.harness.common;

import forge.game.Game;
import forge.game.card.Card;
import forge.game.player.Player;
import forge.game.staticability.StaticAbilityMode;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.util.ArrayList;
import java.util.List;

public final class DevotionPassProbe {
    private DevotionPassProbe() {}
    private static void witness(Game game, String name, int... expected) {
        game.getAction().checkStaticAbilities();
        final List<Integer> actual = new ArrayList<>();
        for (Player p : game.getPlayers()) actual.add(p.getDevotionMod());
        final List<Integer> wanted = java.util.Arrays.stream(expected).boxed().toList();
        if (!actual.equals(wanted)) throw new AssertionError(name + " " + actual + " expected " + wanted);
        System.out.println("DEVOTION " + name + " " + actual);
    }
    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,p->{p.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);p.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        Game g=EtbReplacementProbe.game();
        witness(g,"none",0,0,0,0);
        Card altar=EtbReplacementProbe.load(g,1,"Altar of the Pantheon",ZoneType.Battlefield);
        witness(g,"actual-altar",0,1,0,0);
        Card altar2=EtbReplacementProbe.load(g,3,"Altar of the Pantheon",ZoneType.Battlefield);
        witness(g,"two-owners",0,1,0,1);
        // Keep actual mode but suppress applicability via the native zone rule.
        g.getAction().moveToGraveyard(altar,null);
        witness(g,"one-left-in-graveyard",0,0,0,1);
        g.getAction().moveToGraveyard(altar2,null);
        witness(g,"both-in-graveyard",0,0,0,0);
        // A custom mode in a non-battlefield active source zone must use the
        // full existing condition/ValidPlayer path, not a board-only shortcut.
        Card source=EtbReplacementProbe.load(g,2,"Forest",ZoneType.Exile);
        var modifier=source.addStaticAbility("Mode$ Devotion | ValidPlayer$ You | EffectZone$ Exile | Value$ 2 | Description$ Test devotion");
        if (!modifier.checkMode(StaticAbilityMode.Devotion)) throw new AssertionError("mode");
        witness(g,"exile-source",0,0,2,0);
        source.getCurrentState().removeStaticAbility(modifier);
        // Remove all remaining actual modes; prove stale cached devotion is
        // reset to zero, not retained because the structural proof is empty.
        for(Card c:g.getCardsIn(ZoneType.STATIC_ABILITIES_SOURCE_ZONES)){
            for(var st:new ArrayList<>(c.getStaticAbilities()))if(st.checkMode(StaticAbilityMode.Devotion))c.getCurrentState().removeStaticAbility(st);
        }
        if (g.getCardsIn(ZoneType.STATIC_ABILITIES_SOURCE_ZONES).stream()
                .flatMap(c -> c.getStaticAbilities().stream())
                .anyMatch(st -> st.checkMode(StaticAbilityMode.Devotion)))
            throw new AssertionError("mode still present");
        witness(g,"removed-modifiers",0,0,0,0);
        // Real conditional modifier must fall back rather than treating an
        // inactive mode as structurally absent; evaluation remains per player.
        Card conditional=EtbReplacementProbe.load(g,0,"Forest",ZoneType.Battlefield);
        conditional.addStaticAbility("Mode$ Devotion | ValidPlayer$ You | Condition$ Hellbent | Value$ 3 | Description$ Conditional");
        witness(g,"conditional-true",3,0,0,0);
        EtbReplacementProbe.load(g,0,"Forest",ZoneType.Hand);
        witness(g,"conditional-false",0,0,0,0);
        System.out.println("DEVOTION_PASS");
        System.exit(0);
    }
}
