package forge.harness.common;
import forge.ai.*;
import forge.game.*;
import forge.game.ability.AbilityKey;
import forge.game.ability.ApiType;
import forge.game.ability.effects.ClashEffect;
import forge.game.card.Card;
import forge.game.player.*;
import forge.game.phase.PhaseType;
import forge.game.spellability.SpellAbility;
import forge.game.trigger.TriggerType;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import forge.util.ITriggerEvent;
import forge.util.collect.FCollectionView;
import java.util.*;

public final class MarvoClashTest {
    static void require(boolean value,String msg){if(!value)throw new AssertionError(msg);}
    static final class Choice extends PlayerControllerAi {
        final boolean top;
        final Player desired;
        int reveals=0, opponentChoices=0; String wanted; Set<String> offered=new HashSet<>(); Card target; boolean paid; boolean nativeAi; int attempts; String castName; Integer x; String cost; Set<String> offeredSpellNames=new HashSet<>();
        Choice(Game g,Player p,boolean top,Player desired){
            super(g,p,new LobbyPlayerAi("probe-"+p.getId(),null));
            this.top=top;this.desired=desired;
        }
        @Override public boolean confirmAction(SpellAbility sa, PlayerActionConfirmMode mode, String message, List<String> options, Card cardToShow, Map<String,Object> params) {
            return true;
        }
        @Override public boolean playSaFromPlayEffect(SpellAbility sa){
            attempts++;
            castName=sa.getCardState().getName();
            cost=sa.getPayCosts().toString();
            require(sa.hasParam("WithoutManaCost"),"missing free-cast marker");
            if (target!=null&&sa.usesTargeting()) {
                require(sa.getTargetRestrictions().getAllCandidates(sa).contains(target),"target unavailable");
                sa.getTargets().add(target);
            }
            paid=nativeAi?super.playSaFromPlayEffect(sa):ComputerUtil.playStack(sa,player,getGame());
            x=sa.getXManaCostPaid();
            System.out.println("MARVO_CAST "+castName+" paid="+paid+" x="+x+" cost="+cost);
            return paid;
        }
        @Override public SpellAbility getAbilityToPlay(Card hostCard,List<SpellAbility> abilities,ITriggerEvent triggerEvent) {
            if(wanted!=null&&hostCard.getName().equals(wanted)){
                for(SpellAbility sa:abilities) offeredSpellNames.add(sa.getCardState().getName());
                if(abilities.size()==1)return abilities.get(0);
            }
            return super.getAbilityToPlay(hostCard,abilities,triggerEvent);
        }
        @Override public boolean willPutCardOnTop(Card c){reveals++;return top;}
        @Override public <T extends GameEntity>T chooseSingleEntityForEffect(FCollectionView<T> options,DelayedReveal reveal,SpellAbility sa,String title,boolean optional,Player target,Map<String,Object> params){
            if(wanted!=null){
                boolean cards=false; T pick=null;
                for(T e:options)if(e instanceof Card c){cards=true;offered.add(c.getName());if(c.getName().equals(wanted))pick=e;}
                if(cards)return pick;
            }
            if(desired!=null&&options.contains(desired)){
                opponentChoices++;
                for(T e:options)if(e.equals(desired))return e;
            }
            return super.chooseSingleEntityForEffect(options,reveal,sa,title,optional,target,params);
        }
    }
    static void attack(Game g,Card m,Player d){
        Map<AbilityKey,Object> a=AbilityKey.newMap();
        a.put(AbilityKey.Attacker,m);a.put(AbilityKey.Attacked,d);a.put(AbilityKey.DefendingPlayer,d);a.put(AbilityKey.Defenders,List.of(d));a.put(AbilityKey.OtherAttackers,List.of());
        g.getTriggerHandler().runTrigger(TriggerType.Attacks,a,false);flush(g);
    }
    static void extra(String wanted, boolean throne){
        Game g=EtbReplacementProbe.game();Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,false,d),cd=new Choice(g,d,true,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card m=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        if(throne){Card r=EtbReplacementProbe.load(g,0,"Roaming Throne",ZoneType.Battlefield);r.setChosenType("Rogue");}
        EtbReplacementProbe.load(g,0,"Sol Ring",ZoneType.Library);
        EtbReplacementProbe.load(g,0,"Island",ZoneType.Library);
        EtbReplacementProbe.load(g,2,"Island",ZoneType.Library);
        EtbReplacementProbe.load(g,2,"Swamp",ZoneType.Library);
        if(!throne){
            EtbReplacementProbe.load(g,0,"Archon of Cruelty",ZoneType.Hand);
            EtbReplacementProbe.load(g,0,"Treasure Cruise",ZoneType.Hand);
            EtbReplacementProbe.load(g,0,"Blightsteel Colossus",ZoneType.Hand);
            EtbReplacementProbe.load(g,0,"Swamp",ZoneType.Hand);
            cp.wanted=wanted;
        }
        g.getTriggerHandler().resetActiveTriggers();g.getAction().checkStaticAbilities();g.copyLastState();g.getTriggerHandler().clearWaitingTriggers();g.getStack().clearSimultaneousStack();
        attack(g,m,d);
        require(g.getStack().size()==(throne?2:1),"attack triggers="+g.getStack().size());
        g.getStack().resolveStack();flush(g);
        if(throne){
            require(g.getStack().size()==3,"Throne first clash should leave two win triggers and second attack: "+g.getStack().size());
            System.out.println("MARVO_THRONE_PASS attack=2 win=2");return;
        }
        require(g.getStack().size()==1,"win trigger count");
        g.getStack().resolveStack();flush(g);
        System.out.println("MARVO_OFFER "+cp.offered+" stack="+g.getStack().size());
        require(cp.offered.contains("Archon of Cruelty")&&cp.offered.contains("Treasure Cruise"),"MV8 missing");
        require(!cp.offered.contains("Blightsteel Colossus")&&!cp.offered.contains("Swamp"),"ineligible option");
        boolean cast=false; for(var si:g.getStack())if(si.getSpellAbility().getHostCard().getName().equals(wanted))cast=true;
        require(cast,"no actual free cast for "+wanted);
        System.out.println("MARVO_FREE_CAST_PASS "+wanted+" MV8, no lands, illegal MV12 and land excluded");
    }
    static void prepare(Game g){
        g.getTriggerHandler().resetActiveTriggers();
        g.getAction().checkStaticAbilities();
        g.copyLastState();
        g.getTriggerHandler().clearWaitingTriggers();
        g.getStack().clearSimultaneousStack();
    }
    static void library(Game g, int seat, String top, int count) {
        EtbReplacementProbe.load(g,seat,top,ZoneType.Library);
        for(int i=1;i<count;i++) EtbReplacementProbe.load(g,seat,"Island",ZoneType.Library);
    }
    static void costCase(String label,String cardName,boolean allowed,boolean removeMarvo) {
        Game g=EtbReplacementProbe.game(); Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,true,d),cd=new Choice(g,d,true,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card m=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        for(int i=0;i<4;i++)library(g,i,i==0?"Sol Ring":"Island",30);
        cp.target=EtbReplacementProbe.load(g,2,"Grizzly Bears",ZoneType.Battlefield);
        EtbReplacementProbe.load(g,2,"Forest",ZoneType.Battlefield);
        EtbReplacementProbe.load(g,2,"Forest",ZoneType.Hand);
        if(label.equals("additional-positive")) EtbReplacementProbe.load(g,0,"Memnite",ZoneType.Battlefield);
        Card card=EtbReplacementProbe.load(g,0,cardName,ZoneType.Hand);
        cp.wanted=card.getName();
        prepare(g);
        attack(g,m,d);require(g.getStack().size()==1,"attack stack");
        g.getStack().resolveStack();flush(g);require(g.getStack().size()==1,"win stack");
        if(removeMarvo){g.getAction().moveToGraveyard(m,null);flush(g);}
        int before=p.getCardsIn(ZoneType.Battlefield).size(), life=p.getLife();
        g.getStack().resolveStack();flush(g);
        require(cp.attempts<=1,"multiple optional casts");
        require(cp.paid==allowed,label+" expected="+allowed+" paid="+cp.paid+" offered="+cp.offered+" attempts="+cp.attempts);
        if(allowed){
            require(g.getStack().size()==1,"not exactly one cast on stack");
            if(label.equals("additional-positive")) require(p.getCardsIn(ZoneType.Battlefield).size()==before-1,"sacrifice not paid");
            if(label.equals("alternative-life")) require(p.getLife()==life,"alternate life payment used with free cast");
            if(label.equals("split")) require(cp.castName.equals("Commit") && cp.offeredSpellNames.equals(Set.of("Commit")),"wrong split choices "+cp.offeredSpellNames);
            if(label.equals("x-zero")) require(cp.x==null||cp.x==0,"X must be zero");
        }else require(card.isInZone(ZoneType.Hand),"failed cast lost card");
        System.out.println("MARVO_COST_PASS "+label+" offered="+cp.offered+" paid="+cp.paid+" cast="+cp.castName);
    }
    static void resonator(){
        Game g=EtbReplacementProbe.game();Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,true,d),cd=new Choice(g,d,true,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card m=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        Card r=EtbReplacementProbe.load(g,0,"Strionic Resonator",ZoneType.Battlefield);
        EtbReplacementProbe.load(g,0,"Island",ZoneType.Battlefield);
        EtbReplacementProbe.load(g,0,"Island",ZoneType.Battlefield);
        library(g,0,"Sol Ring",10);library(g,2,"Island",10);
        prepare(g);attack(g,m,d);g.getStack().resolveStack();flush(g);
        SpellAbility trigger=g.getStack().peekAbility();
        SpellAbility sa=r.getSpellAbilities().stream().filter(a->a.getApi()==ApiType.CopySpellAbility).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);sa.getTargets().add(trigger);
        require(ComputerUtil.playStack(sa,p,g),"actual Resonator activation failed");
        require(r.isTapped(),"Resonator cost not paid");
        g.getStack().resolveStack();flush(g);
        require(g.getStack().size()==2,"copy did not create second trigger: "+g.getStack().size());
        int before=p.getZone(ZoneType.Hand).size();
        cp.wanted="DECLINE_FREE_CAST";
        g.getStack().resolveStack();flush(g);
        g.getStack().resolveStack();flush(g);
        require(p.getZone(ZoneType.Hand).size()==before+2,"copy and original must draw twice");
        System.out.println("MARVO_RESONATOR_PASS");
    }
    static void sparkDouble(){
        Game g=EtbReplacementProbe.game();Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,true,d),cd=new Choice(g,d,true,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card m=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        cp.wanted=m.getName();
        Card clone=EtbReplacementProbe.enter(g,EtbReplacementProbe.load(g,0,"Spark Double",ZoneType.Hand));
        require(clone.isInPlay()&&clone.getName().equals(m.getName()),"actual Spark Double clone failed");
        require(!clone.getType().isLegendary(),"Spark Double copy must not be legendary");
        cp.wanted="DECLINE_FREE_CAST";
        library(g,0,"Sol Ring",10);library(g,2,"Island",10);
        prepare(g);attack(g,m,d);require(g.getStack().size()==1,"attack should only trigger attacker");
        g.getStack().resolveStack();flush(g);
        require(g.getStack().size()==2,"both Marvos must see win");
        int before=p.getZone(ZoneType.Hand).size();
        g.getStack().resolveStack();flush(g);g.getStack().resolveStack();flush(g);
        require(p.getZone(ZoneType.Hand).size()==before+2,"both win triggers must draw");
        System.out.println("MARVO_SPARK_DOUBLE_PASS");
    }
    static void flush(Game g){g.getTriggerHandler().runWaitingTriggers();g.getStack().addAllTriggeredAbilitiesToStack();}
    static void run(String label,String defenderTop,boolean keepOwn,boolean keepOpponent,int expected,boolean other){
        Game g=EtbReplacementProbe.game();Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,keepOwn,d),cd=new Choice(g,d,keepOpponent,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card marvo=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        Card ptop=EtbReplacementProbe.load(g,0,"Sol Ring",ZoneType.Library);
        Card pnext=EtbReplacementProbe.load(g,0,"Island",ZoneType.Library);
        Card dtop=EtbReplacementProbe.load(g,2,defenderTop,ZoneType.Library);
        Card dnext=EtbReplacementProbe.load(g,2,"Swamp",ZoneType.Library);
        EtbReplacementProbe.load(g,1,"Blightsteel Colossus",ZoneType.Library);
        EtbReplacementProbe.load(g,3,"Blightsteel Colossus",ZoneType.Library);
        require(p.getZone(ZoneType.Library).get(0).equals(ptop),"unexpected initial own order");
        require(d.getZone(ZoneType.Library).get(0).equals(dtop),"unexpected initial opponent order");
        g.getTriggerHandler().resetActiveTriggers();g.getAction().checkStaticAbilities();g.copyLastState();g.getTriggerHandler().clearWaitingTriggers();g.getStack().clearSimultaneousStack();
        if(other){
            Card source=EtbReplacementProbe.load(g,0,"Research the Deep",ZoneType.Hand);
            SpellAbility clash=source.getFirstSpellAbility().getSubAbility();
            require(clash.getApi()==ApiType.Clash,"real Research the Deep subability not Clash");
            clash.setActivatingPlayer(p);
            g.getStack().freezeStack(null);new ClashEffect().resolve(clash);g.getStack().unfreezeStack();flush(g);
            require(cp.opponentChoices==1,"free opponent choice was not used");
        }else{
            Map<AbilityKey,Object> a=AbilityKey.newMap();
            a.put(AbilityKey.Attacker,marvo);a.put(AbilityKey.Attacked,d);a.put(AbilityKey.DefendingPlayer,d);a.put(AbilityKey.Defenders,List.of(d));a.put(AbilityKey.OtherAttackers,List.of());
            g.getTriggerHandler().runTrigger(TriggerType.Attacks,a,false);flush(g);
            require(g.getStack().size()==1,"attack trigger count "+g.getStack().size());
            g.getStack().resolveStack();flush(g);
            require(cp.opponentChoices==0,"attack incorrectly asked for opponent");
        }
        require(cp.reveals==1&&cd.reveals==1,"wrong clash participants: own="+cp.reveals+" defender="+cd.reveals);
        require(p.getZone(ZoneType.Library).get(0).getName().equals((keepOwn?ptop:pnext).getName()),"own top/bottom not respected");
        require(d.getZone(ZoneType.Library).get(0).getName().equals((keepOpponent?dtop:dnext).getName()),"defender top/bottom not respected");
        long count=0;for(var si:g.getStack())if(si.getSpellAbility().getHostCard().getName().equals(marvo.getName()))count++;
        require(count==expected,"win-trigger count expected="+expected+" actual="+count);
        if(expected==1&&!other&&!keepOwn){
            int hand=p.getZone(ZoneType.Hand).size();
            g.getStack().resolveStack();flush(g);
            require(p.getZone(ZoneType.Hand).size()==hand+1,"winning Marvo failed to draw");
        }
        System.out.println("MARVO_CASE_PASS "+label+" reveals="+cp.reveals+"/"+cd.reveals+" triggers="+count+" freeChoice="+cp.opponentChoices);
    }
    public static void runAll(){
        Map<String,Runnable> tests=new LinkedHashMap<>();
        tests.put("win",()->run("attack-win-bottom-top","Island",false,true,1,false));
        tests.put("tie",()->run("attack-tie-top-bottom","Sol Ring",true,false,0,false));
        tests.put("loss",()->run("attack-loss-bottom-bottom","Archon of Cruelty",false,false,0,false));
        tests.put("other-clash",()->run("other-clash-opponent-choice","Island",false,true,1,true));
        tests.put("throne",()->extra(null,true));
        tests.put("MV8",()->extra("Archon of Cruelty",false));
        tests.put("delve",()->extra("Treasure Cruise",false));
        tests.put("resonator",MarvoClashTest::resonator);
        tests.put("spark-double",MarvoClashTest::sparkDouble);
        tests.put("additional-positive",()->costCase("additional-positive","Village Rites",true,false));
        tests.put("additional-negative",()->costCase("additional-negative","Village Rites",false,true));
        tests.put("alternative-life",()->costCase("alternative-life","Snuff Out",true,false));
        tests.put("split",()->costCase("split","Commit // Memory",true,false));
        tests.put("x-zero",()->costCase("x-zero","Finale of Revelation",true,false));
        List<String> failures=new ArrayList<>();
        for(var test:tests.entrySet()){
            try{test.getValue().run();System.out.println("PASS "+test.getKey());}
            catch(AssertionError|RuntimeException e){failures.add(test.getKey());System.out.println("FAIL "+test.getKey()+" "+e);e.printStackTrace(System.out);}
        }
        require(failures.isEmpty(),"Marvo failures "+failures);
        System.out.println("MARVO_ALL_PASS "+tests.size());
    }
    static void nativeArchonCase(String label,String cardName,boolean allowed,boolean removeMarvo,boolean nativeAi) {
        Game g=EtbReplacementProbe.game(); Player p=g.getPlayers().get(0),d=g.getPlayers().get(2);
        Choice cp=new Choice(g,p,true,d),cd=new Choice(g,d,true,null);
        p.dangerouslySetController(cp);d.dangerouslySetController(cd);
        Card m=EtbReplacementProbe.load(g,0,"Marvo, Deep Operative",ZoneType.Battlefield);
        for(int i=0;i<4;i++)library(g,i,i==0?"Sol Ring":"Island",30);
        if (!label.equals("empty-board")) {
            cp.target=EtbReplacementProbe.load(g,2,"Grizzly Bears",ZoneType.Battlefield);
            EtbReplacementProbe.load(g,2,"Forest",ZoneType.Battlefield);
            EtbReplacementProbe.load(g,2,"Forest",ZoneType.Hand);
        }
        if (label.equals("no-legal-targets")) for (int seat:new int[]{1,2,3})
            EtbReplacementProbe.load(g,seat,"Leyline of Sanctity",ZoneType.Battlefield);
        if(nativeAi) {
            if(label.equals("all-opponents")||label.equals("strongest-with-board")){
                for(int seat:new int[]{1,3}){
                    EtbReplacementProbe.load(g,seat,"Forest",ZoneType.Hand);
                    if(label.equals("all-opponents")) EtbReplacementProbe.load(g,seat,"Grizzly Bears",ZoneType.Battlefield);
                }
                if(label.equals("strongest-with-board")) {d.setLife(42,null);g.getPlayers().get(1).setLife(30,null);g.getPlayers().get(3).setLife(31,null);}
            }
            for(int i=0;i<5;i++){
                Card land=EtbReplacementProbe.load(g,0,i%2==0?"Island":"Swamp",ZoneType.Battlefield);
                land.setTapped(true);
            }
            g.getPhaseHandler().devModeSet(PhaseType.COMBAT_DECLARE_ATTACKERS,p);
        }
        if(label.equals("additional-positive")) EtbReplacementProbe.load(g,0,"Memnite",ZoneType.Battlefield);
        Card card=EtbReplacementProbe.load(g,0,cardName,ZoneType.Hand);
        cp.wanted=card.getName();cp.nativeAi=nativeAi;
        prepare(g);
        attack(g,m,d);require(g.getStack().size()==1,"attack stack");
        g.getStack().resolveStack();flush(g);require(g.getStack().size()==1,"win stack");
        if(removeMarvo){g.getAction().moveToGraveyard(m,null);flush(g);}
        int before=p.getCardsIn(ZoneType.Battlefield).size(), life=p.getLife();
        g.getStack().resolveStack();flush(g);
        require(cp.attempts<=1,"multiple optional casts");
        System.out.println("ARCHON_CASE "+label+" paid="+cp.paid+" offered="+cp.offered+" attempts="+cp.attempts);
        if(nativeAi){
            require(cp.paid==allowed,label+" expected="+allowed+" paid="+cp.paid);
            if (allowed) {
                require(g.getStack().size()==1,"actual free cast missing");
                int[] beforeLife=g.getPlayers().stream().mapToInt(Player::getLife).toArray();
                int expectedSeat=(label.equals("one-opponent-with-board")||label.equals("strongest-with-board"))?2:1;
                g.getStack().resolveStack();flush(g);
                require(card.isInPlay() || p.getCardsIn(ZoneType.Battlefield).stream().anyMatch(x->x.getName().equals(cardName)),"cast did not resolve");
                require(g.getStack().size()==1,"actual Archon ETB missing");
                g.getStack().resolveStack();flush(g);
                require(g.getPlayers().get(expectedSeat).getLife()==beforeLife[expectedSeat]-3,"wrong opponent for actual ETB");
                require(p.getLife()==beforeLife[0]+3,"actual ETB life gain");
                System.out.println("ARCHON_EFFECT_PASS "+label+" target="+expectedSeat);
            }
            return;
        }
    }

    static void runNativeArchonCases() {
        for (String label:List.of("one-opponent-with-board","strongest-with-board","all-opponents","empty-board","no-legal-targets"))
            nativeArchonCase(label,"Archon of Cruelty",!label.equals("no-legal-targets"),false,true);
        Game g=EtbReplacementProbe.game();Player ai=g.getPlayers().get(0);
        Card edict=EtbReplacementProbe.load(g,0,"Cruel Edict",ZoneType.Hand);
        SpellAbility sa=edict.getFirstSpellAbility();sa.setActivatingPlayer(ai);
        require(!SpellApiToAi.Converter.get(sa).doTriggerNoCostWithSubs(ai,sa,false).willingToPlay(),"empty standalone edict must remain rejected");
        System.out.println("EMPTY_STANDALONE_EDICT_REJECTED");
        System.out.println("ARCHON_MULTIPLAYER_PROBE_PASS");
    }
    public static void main(String[] args){
        GuiBase.setInterface(new HeadlessGuiBase(args.length==0?"forge/forge-gui/":args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        if (args.length > 1 && args[1].equals("native-archon")) runNativeArchonCases();
        else runAll();
        System.exit(0);
    }
}
