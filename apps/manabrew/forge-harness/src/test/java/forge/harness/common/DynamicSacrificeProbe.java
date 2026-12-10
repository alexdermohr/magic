package forge.harness.common;

import forge.ai.SpellApiToAi;
import forge.game.Game;
import forge.game.ability.AbilityUtils;
import forge.game.ability.ApiType;
import forge.game.ability.effects.SacrificeEffect;
import forge.game.card.Card;
import forge.game.card.CounterEnumType;
import forge.game.combat.Combat;
import forge.game.ability.effects.TokenEffect;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.util.*;

public final class DynamicSacrificeProbe {
    static void require(boolean value,String msg){if(!value)throw new AssertionError(msg);}
    static void cards(Game g,int seat,int n,String name){for(int i=0;i<n;i++)EtbReplacementProbe.load(g,seat,name,ZoneType.Battlefield);}
    static SpellAbility ability(Card c,String name,Player p){
        SpellAbility sa;
        if(name.equals("Lord Xander, the Collector")){
            var tr=c.getTriggers().stream().filter(t->t.getParamOrDefault("Execute","").equals("TrigSacrifice")).findFirst().orElseThrow();
            sa=tr.ensureAbility().copy(p);sa.setTrigger(tr);
        }else if(name.equals("Rush of Dread")){
            sa=c.getFirstSpellAbility().getAdditionalAbilityList("Choices").stream().filter(x->x.getApi()==ApiType.Sacrifice).findFirst().orElseThrow();
        }else sa=c.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Sacrifice).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);return sa;
    }
    static void run(String label,String name,int strong,int other,boolean mandatory,boolean expected,int target,int amount){
        Game g=EtbReplacementProbe.game();Player ai=g.getPlayers().get(0),p1=g.getPlayers().get(1),p2=g.getPlayers().get(2),p3=g.getPlayers().get(3);
        p1.setLife(50,null);p2.setLife(30,null);p3.setLife(20,null);
        cards(g,1,strong,"Grizzly Bears");cards(g,2,other,"Grizzly Bears");
        if (label.equals("urborg-two-deaths")) {
            for(int i=0;i<2;i++){
                Card dying=EtbReplacementProbe.load(g,0,"Grizzly Bears",ZoneType.Battlefield);
                g.getAction().moveToGraveyard(dying,null);
            }
        }
        if (name.equals("Dispense Justice")) {
            for(int i=0;i<3;i++)EtbReplacementProbe.load(g,0,"Sol Ring",ZoneType.Battlefield);
            Combat combat=new Combat(p2);g.getPhaseHandler().setCombat(combat);
            for(Card attacker:p2.getCardsIn(ZoneType.Battlefield)){
                attacker.setSickness(false);combat.addAttacker(attacker,ai);
            }
        }
        if(name.equals("Gideon's Triumph")){
            EtbReplacementProbe.load(g,0,"Gideon Jura",ZoneType.Battlefield);
            for(Card attacker:p2.getCardsIn(ZoneType.Battlefield))
                attacker.getDamageHistory().setCreatureAttackedThisCombat(ai,0);
        }
        Card c=EtbReplacementProbe.load(g,0,name,name.equals("Rakdos Riteknife")?ZoneType.Battlefield:ZoneType.Hand);
        if(label.equals("riteknife-two-blood"))c.setCounters(CounterEnumType.BLOOD,2);
        SpellAbility sa=ability(c,name,ai);
        g.getTriggerHandler().resetActiveTriggers();g.getAction().checkStaticAbilities();g.copyLastState();
        var decision=name.equals("Rakdos Riteknife")
                ?SpellApiToAi.Converter.get(sa).chkDrawback(ai,sa)
                :SpellApiToAi.Converter.get(sa).doTriggerNoCostWithSubs(ai,sa,mandatory);
        boolean willing=decision.willingToPlay();
        var targets=sa.getTargets().getTargetPlayers().iterator();
        int got=targets.hasNext()?targets.next().getId():-1;
        int resolved=got<0?-1:AbilityUtils.calculateAmount(c,sa.getParamOrDefault("Amount","1"),sa);
        System.out.println("DYNAMIC_CASE "+label+" willing="+willing+" target="+got+" amount="+resolved+" decision="+decision);
        require(willing==expected,label+" expected willing "+expected);
        if(expected){
            require(got==target&&resolved==amount,label+" expected target/amount "+target+"/"+amount);
            if(amount>0){
                int before=g.getPlayers().get(target).getCardsIn(ZoneType.Battlefield).size();
                new SacrificeEffect().resolve(sa);
                int after=g.getPlayers().get(target).getCardsIn(ZoneType.Battlefield).size();
                require(before-after==amount,label+" actual sacrifice "+(before-after));
                System.out.println("DYNAMIC_RESOLUTION "+label+" sacrificed="+(before-after));
            }
        }
    }
    static void pendingToken(){
        Game g=EtbReplacementProbe.game();Player ai=g.getPlayers().get(0);
        cards(g,2,2,"Grizzly Bears");cards(g,2,2,"Forest");
        Card c=EtbReplacementProbe.load(g,0,"Din of the Fireherd",ZoneType.Hand);
        SpellAbility root=c.getFirstSpellAbility();root.setActivatingPlayer(ai);
        SpellAbility sub=root.getSubAbility();sub.setActivatingPlayer(ai);
        g.getTriggerHandler().resetActiveTriggers();g.getAction().checkStaticAbilities();g.copyLastState();
        require(AbilityUtils.calculateAmount(c,sub.getParam("Amount"),sub)==0,"Din starts before token");
        require(SpellApiToAi.Converter.get(sub).chkDrawback(ai,sub).willingToPlay(),"pending token changes dynamic amount; cannot reject");
        require(sub.getTargets().getTargetPlayers().iterator().next()==g.getPlayers().get(2),"Din target");
        g.getStack().freezeStack(null);
        new TokenEffect().resolve(root);
        g.copyLastState();
        require(AbilityUtils.calculateAmount(c,sub.getParam("Amount"),sub)==1,"actual Din token missing");
        int before=g.getPlayers().get(2).getCardsIn(ZoneType.Battlefield).size();
        new SacrificeEffect().resolve(sub);g.getStack().unfreezeStack();
        require(g.getPlayers().get(2).getCardsIn(ZoneType.Battlefield).size()==before-1,"Din actual sacrifice");
        System.out.println("DYNAMIC_RESOLUTION din-pending-token sacrificed=1");
    }
    public static void main(String[] args){
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,p->{p.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);p.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        var cases=new LinkedHashMap<String,Runnable>();
        cases.put("curse-target-dependent",()->run("curse-target-dependent","Curse of the Cabal",1,4,false,true,2,2));
        cases.put("curse-strongest-productive",()->run("curse-strongest-productive","Curse of the Cabal",4,6,false,true,1,2));
        cases.put("curse-zero-all",()->run("curse-zero-all","Curse of the Cabal",1,1,false,false,-1,-1));
        cases.put("xander-death-mandatory",()->run("xander-death-mandatory","Lord Xander, the Collector",1,5,true,true,2,2));
        cases.put("xander-all-empty-mandatory",()->run("xander-all-empty-mandatory","Lord Xander, the Collector",0,0,true,true,1,0));
        cases.put("rush-target-dependent",()->run("rush-target-dependent","Rush of Dread",0,5,false,true,2,3));
        cases.put("rush-strongest-productive",()->run("rush-strongest-productive","Rush of Dread",3,5,false,true,1,2));
        cases.put("urborg-zero-no-op",()->run("urborg-zero-no-op","Urborg Justice",3,5,false,false,-1,-1));
        cases.put("dead-drop-inadequate",()->run("dead-drop-inadequate","Dead Drop",1,1,false,false,-1,-1));
        cases.put("dead-drop-other-eligible",()->run("dead-drop-other-eligible","Dead Drop",1,3,false,true,2,2));
        cases.put("urborg-two-deaths",()->run("urborg-two-deaths","Urborg Justice",1,3,false,true,2,2));
        cases.put("riteknife-zero",()->run("riteknife-zero","Rakdos Riteknife",3,5,false,false,-1,-1));
        cases.put("riteknife-two-blood",()->run("riteknife-two-blood","Rakdos Riteknife",1,3,false,true,2,2));
        cases.put("dispense-metalcraft",()->run("dispense-metalcraft","Dispense Justice",3,3,false,true,2,2));
        cases.put("gideon-combat-history",()->run("gideon-combat-history","Gideon's Triumph",3,3,false,true,2,2));
        cases.put("din-pending-token",DynamicSacrificeProbe::pendingToken);
        int pass=0;for(var e:cases.entrySet())try{e.getValue().run();pass++;}catch(Throwable ex){System.out.println("DYNAMIC_FAIL "+e.getKey()+" "+ex);ex.printStackTrace(System.out);}
        System.out.println("DYNAMIC_RESULT "+pass+"/"+cases.size());System.exit(pass==cases.size()?0:1);
    }
}
