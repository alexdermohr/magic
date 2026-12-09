package forge.harness.common;
import forge.card.CardType;
import forge.game.*;
import forge.game.ability.AbilityFactory;
import forge.game.ability.ApiType;
import forge.game.card.Card;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.lang.reflect.Method;
import java.util.*;

public final class FixedManaXProbe {
    static Method method;
    static void run(String label, int size, boolean expected) throws Exception {
        Game g=EtbReplacementProbe.game();
        Player p=g.getPlayers().get(0);
        Card host=EtbReplacementProbe.load(g,0,"Chatterfang, Squirrel General",ZoneType.Battlefield);
        host.setSickness(true);
        SpellAbility sa=host.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Pump).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);
        EtbReplacementProbe.load(g,0,"Cryptolith Rite",ZoneType.Battlefield);
        for(int i=0;i<size;i++){
            Card c=EtbReplacementProbe.load(g,0,"Grizzly Bears",ZoneType.Battlefield);
            c.setType(CardType.parse("Creature Squirrel",true));
            c.setSickness(true);
        }
        Card land=EtbReplacementProbe.load(g,0,label.equals("black")?"Swamp":"Forest",ZoneType.Battlefield);
        if(label.equals("restricted")){
            land.addSpellAbility(AbilityFactory.getAbility("AB$ Mana | Cost$ T | Produced$ B | Amount$ 1 | RestrictValid$ Activated.XCostGE2 | SpellDescription$ Restricted mana",land));
        }
        if(label.equals("reduction")){
            land.addStaticAbility("Mode$ ReduceCost | ValidSpell$ Activated.XCostGE2 | Amount$ 1 | Color$ B | IgnoreGeneric$ True | Description$ X-dependent reduction");
        }
        if(label.equals("raise")){
            land.addStaticAbility("Mode$ RaiseCost | ValidSpell$ Activated.XCostEQ1 | Cost$ 1 | Description$ X-dependent increase");
        }
        if(label.equals("irrelevant-restricted")) {
            land.addSpellAbility(AbilityFactory.getAbility("AB$ Mana | Cost$ T | Produced$ B | Amount$ 1 | RestrictValid$ Spell.Legendary | SpellDescription$ Spell-only mana",land));
        }
        if(label.equals("irrelevant-cost")) {
            land.addStaticAbility("Mode$ ReduceCost | Type$ Spell | Amount$ 1 | Color$ B | IgnoreGeneric$ True | Description$ Spell-only reduction");
            land.addStaticAbility("Mode$ RaiseCost | Type$ Spell | Cost$ 1 | Description$ Spell-only increase");
        }
        if(label.equals("irrelevant-convert")) {
            EtbReplacementProbe.load(g,1,"Agatha's Soul Cauldron",ZoneType.Battlefield);
        }
        g.getAction().checkStaticAbilities();
        g.getTriggerHandler().resetActiveTriggers();
        g.copyLastState();
        long start=System.nanoTime();
        boolean actual=(boolean)method.invoke(null,sa,p,Collections.emptySet());
        long ms=(System.nanoTime()-start)/1000000;
        if(actual!=expected)throw new AssertionError(label+" actual "+actual+" params "+sa.getMapParams()+" cost "+sa.getPayCosts());
        if(sa.getXManaCostPaid()!=null)throw new AssertionError("X not restored");
        if(p.getCardsIn(ZoneType.Battlefield).stream().anyMatch(Card::isTapped))throw new AssertionError("probe tapped a card");
        {
            Method proof=ActionSpace.class.getDeclaredMethod("fixedManaIndependentOfSacrificeX",SpellAbility.class,Player.class,Set.class);
            proof.setAccessible(true);
            sa.setXManaCostPaid(1);
            boolean valid=(boolean)proof.invoke(null,sa,p,Collections.emptySet());
            sa.setXManaCostPaid(null);
            boolean expectedProof=!List.of("restricted","reduction","raise").contains(label);
            if(valid!=expectedProof)throw new AssertionError("marker-free proof "+label+" actual="+valid);
            System.out.println("FIXED_X_PROOF "+label+" "+valid);
        }
        System.out.println("FIXED_X_WITNESS "+label+" size="+size+" payable="+actual+" x="+sa.getXManaCostPaid());
        System.out.println("FIXED_X_TIMING "+label+" size="+size+" ms="+ms);
    }
    public static void main(String[] args)throws Exception{
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        method=ActionSpace.class.getDeclaredMethod("canPayManaWithAnnouncedX",SpellAbility.class,Player.class,Set.class);
        method.setAccessible(true);
        if(args.length>1&&args[1].equals("heavy")){
            run("unpayable",264,false);
        }else{
            run("unpayable",16,false);
            run("black",16,true);
            run("restricted",16,true);
            run("reduction",16,true);
            run("raise",16,false);
            run("irrelevant-restricted",16,false);
            run("irrelevant-cost",16,false);
            run("irrelevant-convert",16,false);
            run("unpayable",264,false);
        }
        System.out.println("FIXED_MANA_X_PROBE_PASS");
        System.exit(0);
    }
}
