package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.*;
import forge.game.ability.AbilityKey;
import forge.game.ability.ApiType;
import forge.game.ability.effects.EffectEffect;
import forge.game.ability.effects.TokenEffect;
import forge.game.card.Card;
import forge.game.card.CardZoneTable;
import forge.game.card.CounterEnumType;
import forge.game.keyword.Keyword;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import forge.util.MyRandom;
import java.util.*;

public final class EtbReplacementProbe {
    static void require(boolean b, String message) { if (!b) throw new AssertionError(message); }
    static Game game() {
        Game.setRunawayTokensPerEffectCap(100);
        Game.setRunawayCardsPerTurnCap(1000);
        Game.setRunawayTriggersPerTurnCap(5000);
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i=0;i<4;i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-"+i,null)));
        GameRules rules=new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setRenderAbilityText(false);
        Game g=new Game(players,rules,new Match(rules,players,"EtbReplacementProbe"));
        g.setAge(GameStage.Play);
        for(Player p:g.getPlayers()){p.setStartingLife(40);p.setLife(40,null);}
        g.getPhaseHandler().devModeSet(PhaseType.MAIN1,g.getPlayers().get(0));
        g.getPhaseHandler().onStackResolved();
        return g;
    }
    static Card load(Game g,int owner,String name,ZoneType zone) {
        Player p=g.getPlayers().get(owner);
        IPaperCard paper=FModel.getMagicDb().getCommonCards().getCard(name);
        if(paper==null){StaticData.instance().attemptToLoadCard(name);paper=FModel.getMagicDb().getCommonCards().getCard(name);}
        require(paper!=null,"missing "+name);
        Card card=Card.fromPaperCard(paper,p);
        card.setGameTimestamp(g.getNextTimestamp());p.getZone(zone).add(card);
        return card;
    }
    static CardZoneTable prepare(Game g) {
        g.getTriggerHandler().resetActiveTriggers();
        g.getAction().checkStaticAbilities();
        g.copyLastState();
        g.getTriggerHandler().clearWaitingTriggers();
        g.getStack().clearSimultaneousStack();
        g.getStack().freezeStack(null);
        return new CardZoneTable(g.getLastStateBattlefield(),g.getLastStateGraveyard());
    }
    static Card move(Game g,Card c,CardZoneTable table) {
        Map<AbilityKey,Object> params=AbilityKey.newMap();
        AbilityKey.addCardZoneTableParams(params,table);
        return g.getAction().moveToPlay(c,null,params);
    }
    static void finish(Game g,CardZoneTable table) {
        table.triggerChangesZoneAll(g,null);
        g.getStack().unfreezeStack();
        require(!g.isGameOver(),"unexpected game over");
    }
    static Card enter(Game g,Card c) {
        CardZoneTable t=prepare(g);
        Card result=move(g,c,t);finish(g,t);return result;
    }
    static void cantHappen() {
        Game g=game();
        load(g,0,"Grafdigger's Cage",ZoneType.Battlefield);
        load(g,0,"Essence of the Wild",ZoneType.Battlefield);
        Card c=load(g,0,"Grizzly Bears",ZoneType.Graveyard);
        Card result=enter(g,c);
        require(!result.isInPlay()&&c.getOwner().getCardsIn(ZoneType.Graveyard).contains(c),"Cage did not prevent entry");
        System.out.println("ETB_WITNESS cant-happen zone="+result.getZone().getZoneType());
    }
    static void bloodMoon() {
        Game g=game();
        load(g,1,"Blood Moon",ZoneType.Battlefield);
        Card c=enter(g,load(g,0,"Stomping Ground",ZoneType.Hand));
        require(c.isInPlay()&&!c.isTapped(),"Blood Moon must remove shock-land ETB replacement");
        require(c.getController().getLife()==40&&c.getType().hasSubtype("Mountain")&&!c.getType().hasSubtype("Forest"),"Blood Moon type/life");
        System.out.println("ETB_WITNESS blood-moon tapped="+c.isTapped()+" life="+c.getController().getLife()+" type="+c.getType());
    }
    static void renata(String control,int expected) {
        Game g=game();
        load(g,0,"Renata, Called to the Hunt",ZoneType.Battlefield);
        if(control!=null)load(g,1,control,ZoneType.Battlefield);
        Card c=enter(g,load(g,0,"Grizzly Bears",ZoneType.Hand));
        require(c.isInPlay()&&c.getCounters(CounterEnumType.P1P1)==expected,"Renata counters "+control+" actual "+c.getCounters(CounterEnumType.P1P1));
        System.out.println("ETB_WITNESS renata="+control+" counters="+c.getCounters(CounterEnumType.P1P1)+" pt="+c.getNetPower()+"/"+c.getNetToughness());
    }
    static void simultaneous(boolean renataFirst) {
        Game g=game();
        Card r=load(g,0,"Renata, Called to the Hunt",ZoneType.Hand);
        Card c=load(g,0,"Grizzly Bears",ZoneType.Hand);
        CardZoneTable t=prepare(g);
        Card rr,cc;
        if(renataFirst){rr=move(g,r,t);cc=move(g,c,t);}else{cc=move(g,c,t);rr=move(g,r,t);}
        finish(g,t);
        require(rr.isInPlay()&&cc.isInPlay()&&cc.getCounters(CounterEnumType.P1P1)==0,"simultaneous Renata incorrectly affected newcomer");
        System.out.println("ETB_WITNESS simultaneous renata-first="+renataFirst+" counters="+cc.getCounters(CounterEnumType.P1P1));
    }
    static long replacementLogs(Game g) {
        return g.getGameLog().getLogEntries(null).stream().filter(e->e.type()==GameLogEntryType.EFFECT_REPLACED).count();
    }
    static void riot() {
        Game g=game();
        load(g,0,"Rhythm of the Wild",ZoneType.Battlefield);
        Card c=load(g,0,"Gruul Spellbreaker",ZoneType.Hand);
        long before=replacementLogs(g);
        Card x=enter(g,c);
        long delta=replacementLogs(g)-before;
        require(x.isInPlay()&&delta==2,"two Riot replacements expected, got "+delta);
        int counters=x.getCounters(CounterEnumType.P1P1);
        require(counters>=0&&counters<=2&&(counters==2||x.hasKeyword(Keyword.HASTE)),"invalid Riot outcome");
        System.out.println("ETB_WITNESS riot replacements="+delta+" counters="+counters+" haste="+x.hasKeyword(Keyword.HASTE));
    }
    static void controlThenCopy() {
        Game g=game();
        Player p=g.getPlayers().get(0),q=g.getPlayers().get(1);
        load(g,0,"Essence of the Wild",ZoneType.Battlefield);
        Card effect=load(g,0,"Gather Specimens",ZoneType.Hand);
        SpellAbility sa=effect.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Effect).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);
        new EffectEffect().resolve(sa);
        Card c=enter(g,load(g,1,"Grizzly Bears",ZoneType.Hand));
        require(c.isInPlay()&&c.getOwner()==q&&c.getController()==p&&c.getName().equals("Essence of the Wild"),"control then copy actual "+c.getName()+" owner="+c.getOwner()+" controller="+c.getController());
        System.out.println("ETB_WITNESS control-copy name="+c.getName()+" owner="+c.getOwner().getId()+" controller="+c.getController().getId());
    }
    public static final class EventWitness {
        final StringBuilder ids = new StringBuilder();
        @com.google.common.eventbus.Subscribe
        public void stats(forge.game.event.GameEventCardStatsChanged e) {
            ids.append('[');
            for (var c : e.cards()) ids.append(c.getId()).append(':')
                    .append(c.getCurrentState().getPower()).append('/')
                    .append(c.getCurrentState().getToughness()).append(';');
            ids.append(']');
        }
    }
    static void tokenEntry(String label,String effect,int owner,boolean freeze,boolean tapped,int counters,String name,int expectedQueue){
        Game g=EtbReplacementProbe.game();
        Player p=g.getPlayers().get(0);
        Card girl=EtbReplacementProbe.load(g,0,"The Unbeatable Squirrel Girl",ZoneType.Battlefield);
        SpellAbility sa=girl.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Token&&x.hasParam("TokenAmount")).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);
        if(effect!=null)EtbReplacementProbe.load(g,owner,effect,ZoneType.Battlefield);
        if(label.equals("svar-unknown")) {
            girl.setSVar("ProofUnknown","SVar:ProofRuleHint:1");
            girl.addStaticAbility("Mode$ Continuous | Affected$ Creature.YouCtrl | AddSVar$ ProofUnknown | Description$ Unknown SVar");
        }
        if(label.equals("trigger-unknown")) {
            girl.setSVar("ProofTrigger","Mode$ CounterTypeAddedAll | ValidObject$ Card.Self | TriggerZones$ Battlefield | Execute$ ProofDraw | TriggerDescription$ Counter draw");
            girl.setSVar("ProofDraw","DB$ Draw");
            girl.addStaticAbility("Mode$ Continuous | Affected$ Creature.YouCtrl | AddTrigger$ ProofTrigger | Description$ Counter trigger");
        }
        g.getTriggerHandler().resetActiveTriggers();
        g.getAction().checkStaticAbilities();
        g.copyLastState();
        g.getTriggerHandler().clearWaitingTriggers();
        if(label.equals("command")) girl.getStaticCommandList().add(new Object[]{
                "1", "EQ2", girl, (forge.GameCommand) () -> { throw new AssertionError("nonmatching static command"); }});
        if(freeze)g.getStack().freezeStack(null);
        EventWitness events = new EventWitness();
        g.subscribeToEvents(events);
        new TokenEffect().resolve(sa);
        // Verify the event pulse, including fallback with counters or dynamic effects.
        String expectedEvents = switch (label) {
            case "renata" -> "[2:5/3;][4:2/2;][2:5/3;]";
            case "essence" -> "[4:6/6;][4:6/6;]";
            case "dynamic" -> "[1:4/4;4:1/1;][1:5/5;4:2/2;]";
            case "svar-unknown", "trigger-unknown" -> "[1:4/4;3:1/1;][1:4/4;3:1/1;]";
            case "trigger-known" -> "[1:4/4;2:4/3;4:1/1;][1:4/4;2:4/3;4:1/1;]";
            case "mana-grant" -> "[1:4/4;4:1/1;][1:4/4;4:1/1;]";
            default -> "";
        };
        require(expectedEvents.equals(events.ids.toString()), label+" event pulse "+events.ids);
        System.out.println("REAL_EVENT_WITNESS "+label+" "+events.ids);
        int queued=g.getTriggerHandler().getWaitingTriggerCount();
        List<Card> tokens=p.getCardsIn(ZoneType.Battlefield).stream().filter(Card::isToken).toList();
        require(tokens.size()==1,"token count "+label+" "+tokens.size());
        Card t=tokens.get(0);
        require(t.isTapped()==tapped,label+" tapped");
        require(t.getCounters(CounterEnumType.P1P1)==counters,label+" counters");
        require(t.getName().equals(name),label+" name "+t.getName());
        require(queued==expectedQueue,label+" queued "+queued);
        if (label.equals("mana-grant")) {
            require(t.getManaAbilities().size()==1 && girl.getManaAbilities().size()==1,
                    "continuous mana grant must remain available on both creatures");
        }
        if (label.equals("trigger-known")) {
            require(t.getTriggers().stream().anyMatch(tr -> tr.getMode()==forge.game.trigger.TriggerType.CounterTypeAddedAll),
                    "continuous counter trigger must remain on the entrant");
        }
        System.out.println("TOKEN_ETB_WITNESS "+label+" "+t.getName()+" tapped="+t.isTapped()+" counters="+t.getCounters(CounterEnumType.P1P1)+" queued="+queued+" pt="+t.getNetPower()+"/"+t.getNetToughness());
        // Affected-card/queue witnesses already exist. Compare real grants,
        // stable IDs, ability text and trigger identity as well, since merely
        // equal visible P/T does not prove equivalent future choices.
        for (Card c : g.getPlayers().stream().flatMap(pl -> pl.getCardsIn(ZoneType.Battlefield).stream()).sorted(java.util.Comparator.comparingInt(Card::getId)).toList()) {
            StringBuilder w = new StringBuilder();
            for (var a : c.getSpellAbilities()) w.append(" A").append(a.getId()).append(':').append(a.getApi()).append(':').append(a.getDescription());
            for (var tr : c.getTriggers()) w.append(" T").append(tr.getId()).append(':').append(tr.getMode()).append(':').append(tr.toString());
            System.out.println("POST_ETB_IDENTITY " + label + " " + c.getId() + " " + c.getName() + w);
        }
        System.out.println("POST_ETB_VERSION " + label + " " + g.getStateVersion());
        if(freeze)g.getStack().unfreezeStack();
        require(!g.isGameOver(),"game over "+label);
    }
    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        Map<String,Runnable> tests=new LinkedHashMap<>();
        tests.put("cant-happen",EtbReplacementProbe::cantHappen);
        tests.put("blood-moon",EtbReplacementProbe::bloodMoon);
        tests.put("renata",()->renata(null,1));
        tests.put("solemnity",()->renata("Solemnity",0));
        tests.put("torpor-orb",()->renata("Torpor Orb",1));
        tests.put("simultaneous-first",()->simultaneous(true));
        tests.put("simultaneous-last",()->simultaneous(false));
        tests.put("riot",EtbReplacementProbe::riot);
        tests.put("control-copy",EtbReplacementProbe::controlThenCopy);
        tests.put("token-plain",()->tokenEntry("plain",null,0,true,false,0,"Squirrel Token",11));
        tests.put("token-unfrozen",()->tokenEntry("unfrozen",null,0,false,false,0,"Squirrel Token",1));
        tests.put("token-authority",()->tokenEntry("authority","Authority of the Consuls",1,true,true,0,"Squirrel Token",16));
        tests.put("token-renata",()->tokenEntry("renata","Renata, Called to the Hunt",0,true,false,1,"Squirrel Token",21));
        tests.put("token-essence",()->tokenEntry("essence","Essence of the Wild",0,true,false,0,"Essence of the Wild",14));
        tests.put("token-always",()->tokenEntry("always","Darksteel Reactor",1,true,false,0,"Squirrel Token",11));
        tests.put("token-devotion",()->tokenEntry("devotion","Altar of the Pantheon",1,true,false,0,"Squirrel Token",11));
        tests.put("token-dynamic",()->tokenEntry("dynamic","Coat of Arms",1,true,false,0,"Squirrel Token",11));
        tests.put("token-command",()->tokenEntry("command",null,0,true,false,0,"Squirrel Token",11));
        tests.put("token-svar-known",()->tokenEntry("svar-known","Buster Sword",0,true,false,0,"Squirrel Token",11));
        tests.put("token-svar-unknown",()->tokenEntry("svar-unknown",null,0,true,false,0,"Squirrel Token",11));
        tests.put("token-trigger-known",()->tokenEntry("trigger-known","Danny Pink",0,true,false,0,"Squirrel Token",11));
        tests.put("token-mana-grant",()->tokenEntry("mana-grant","Cryptolith Rite",0,true,false,0,"Squirrel Token",11));
        tests.put("token-trigger-unknown",()->tokenEntry("trigger-unknown",null,0,true,false,0,"Squirrel Token",11));
        int pass=0;
        for(var test:tests.entrySet()) {
            try {test.getValue().run();pass++;System.out.println("ETB_CASE_PASS "+test.getKey());}
            catch(AssertionError|RuntimeException e){System.out.println("ETB_CASE_FAIL "+test.getKey()+" "+e);e.printStackTrace(System.out);}
        }
        System.out.println("ETB_PROBE_RESULT "+pass+"/"+tests.size());
        System.exit(pass==tests.size()?0:1);
    }
}