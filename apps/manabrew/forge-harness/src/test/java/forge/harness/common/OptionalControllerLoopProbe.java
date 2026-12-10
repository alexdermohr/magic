package forge.harness.common;

import forge.ai.ComputerUtil;
import forge.ai.LobbyPlayerAi;
import forge.ai.PlayerControllerAi;
import forge.game.Game;
import forge.game.GameEndReason;
import forge.game.ability.AbilityKey;
import forge.game.ability.ApiType;
import forge.game.card.Card;
import forge.game.card.CardZoneTable;
import forge.game.card.CounterEnumType;
import forge.game.player.Player;
import forge.game.spellability.SpellAbility;
import forge.game.trigger.WrappedAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.util.ArrayList;
import java.util.List;

public final class OptionalControllerLoopProbe {
    static void require(boolean value,String msg){if(!value)throw new AssertionError(msg);}
    static final class Choice extends PlayerControllerAi {
        final Card oak;
        final int acceptLimit;
        int yes,no,targeted;
        Choice(Game g,Player p,Card oak,int acceptLimit){
            super(g,p,new LobbyPlayerAi("optional-loop",null));
            this.oak=oak;this.acceptLimit=acceptLimit;
        }
        @Override public boolean confirmTrigger(WrappedAbility wrapper){
            if(wrapper.getHostCard().getName().equals("Scurry Oak")&&wrapper.getApi()==ApiType.Token){
                require(!wrapper.isMandatory(),"optional trigger reported mandatory");
                if(yes<acceptLimit){yes++;return true;}
                no++;return false;
            }
            return super.confirmTrigger(wrapper);
        }
        @Override public void orderAndPlaySimultaneousSa(List<SpellAbility> abilities){
            for(SpellAbility sa:new ArrayList<>(abilities)){
                if(sa.getHostCard().getName().equals("Ivy Lane Denizen")&&sa.getApi()==ApiType.PutCounter){
                    require(sa.usesTargeting()&&sa.canTarget(oak),"Oak target not legal");
                    sa.resetTargets();sa.getTargets().add(oak);
                    require(sa.isTargetNumberValid(),"invalid target number");
                    targeted++;require(ComputerUtil.playStack(sa,player,getGame()),"Ivy trigger not added to stack");
                }else super.orderAndPlaySimultaneousSa(new ArrayList<>(List.of(sa)));
            }
        }
    }
    static int created(Game g)throws Exception{
        var f=Game.class.getDeclaredField("cardsCreatedThisTurn");f.setAccessible(true);return f.getInt(g);
    }
    static void run(int limit,boolean guard)throws Exception{
        Game g=EtbReplacementProbe.game();Game.setRunawayTokensPerEffectCap(0);
        Player p=g.getPlayers().get(0);
        Card oak=EtbReplacementProbe.load(g,0,"Scurry Oak",ZoneType.Battlefield);
        EtbReplacementProbe.load(g,0,"Ivy Lane Denizen",ZoneType.Battlefield);
        Card elf=EtbReplacementProbe.load(g,0,"Llanowar Elves",ZoneType.Hand);
        Choice c=new Choice(g,p,oak,limit);p.dangerouslySetController(c);
        CardZoneTable t=EtbReplacementProbe.prepare(g);
        if(guard)Game.setRunawayCardsPerTurnCap(created(g)+32);
        boolean hit=false;int resolved=0;String message="";
        try{
            EtbReplacementProbe.move(g,elf,t);EtbReplacementProbe.finish(g,t);
            for(;resolved<300&&!g.isGameOver();resolved++){
                do{g.getAction().checkStateEffects(false);if(g.isGameOver())break;}
                while(g.getStack().addAllTriggeredAbilitiesToStack());
                if(g.isGameOver()||g.getStack().isEmpty())break;
                g.getStack().resolveStack();
            }
        }catch(Game.RunawayGameException e){hit=true;message=e.getMessage();}
        long tokens=p.getCardsIn(ZoneType.Battlefield).stream().filter(x->x.isToken()&&x.getName().equals("Squirrel Token")).count();
        int counters=oak.getCounters(CounterEnumType.P1P1);
        System.out.println("OPTIONAL_CONTROLLER_LOOP limit="+limit+" guard="+hit+" yes="+c.yes+" no="+c.no+" targets="+c.targeted+" tokens="+tokens+" counters="+counters+" resolved="+resolved+" gameOver="+g.isGameOver()+" reason="+message);
        if(guard){
            require(hit&&g.isGameOver()&&c.no==0&&c.yes>=4&&tokens>=4&&resolved<300,"always-accept optional loop not bounded");
            require(message.contains("cards created")&&!message.contains("copies of one token"),"not the cumulative allocation guard");
        }else{
            require(!hit&&!g.isGameOver()&&g.getStack().isEmpty()&&c.no==1&&c.yes==limit,"decline did not end loop naturally");
            require(tokens==limit&&c.targeted==limit+1&&counters==limit+1,"finite loop lost/repeated effects");
        }
    }
    public static void main(String[] args)throws Exception{
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,p->{p.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);p.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        run(0,false);run(4,false);run(Integer.MAX_VALUE,true);
        System.out.println("OPTIONAL_CONTROLLER_LOOP_PASS");System.exit(0);
    }
}
