package forge.harness.common;
import forge.StaticData;
import forge.ai.ComputerUtilCost;
import forge.ai.AiPlayDecision;
import forge.ai.PlayerControllerAi;
import forge.ai.LobbyPlayerAi;
import forge.ai.simulation.ComboAssembly;
import forge.deck.Deck;
import forge.game.*;
import forge.game.card.Card;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

public final class XEligibilityProbe {
    private static Game game() {
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i=0; i<4; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-"+i,null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setRenderAbilityText(false);
        Game game = new Game(players,rules,new Match(rules,players,"XEligibilityProbe"));
        game.setAge(GameStage.Play);
        for (Player p: game.getPlayers()) { p.setStartingLife(40); p.setLife(40,null); }
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1,game.getPlayers().get(0));
        return game;
    }
    private static Card load(Game game, String name, ZoneType zone) {
        Player player=game.getPlayers().get(0);
        IPaperCard paper=FModel.getMagicDb().getCommonCards().getCard(name);
        if(paper==null){ StaticData.instance().attemptToLoadCard(name); paper=FModel.getMagicDb().getCommonCards().getCard(name); }
        if(paper==null)throw new AssertionError(name);
        Card card=Card.fromPaperCard(paper,player);
        card.setGameTimestamp(game.getNextTimestamp());
        player.getZone(zone).add(card);
        return card;
    }
    private static void require(boolean condition,String detail){if(!condition)throw new AssertionError(detail);}
    private static SpellAbility fixture(String card,int lands,String cap){
        Game g=game();
        for(int i=0;i<lands;i++) load(g,i%2==0?"Forest":"Island",ZoneType.Battlefield);
        SpellAbility sa=load(g,card,ZoneType.Hand).getFirstSpellAbility();
        sa.setActivatingPlayer(g.getPlayers().get(0));
        if(cap!=null) {
            String[] parts = cap.split(":", 2);
            sa.putParam(parts[0],parts.length == 1 ? "0" : parts[1]);
        }
        g.getAction().checkStaticAbilities(false);
        return sa;
    }
    private static void compare(String card,int lands,String cap){
        SpellAbility old=fixture(card,lands,cap);
        int expected=ComputerUtilCost.setMaxXValue(old,old.getActivatingPlayer(),false);
        SpellAbility now=fixture(card,lands,cap);
        boolean dead=ComboAssembly.deadOnArrival(now.getActivatingPlayer(),now);
        Integer after=now.getXManaCostPaid();
        require(dead==(expected<1),card+" lands="+lands+" expected="+expected+" actual="+dead);
        if(expected>0 && cap==null) require(after==null,"positive eligibility must not announce X, "+card+" after="+after);
        if(expected<=0) require(after!=null && after==expected,"zero path must preserve X rejection "+card+" actual="+after);
        if(expected>0 && cap!=null) require(after!=null && after==expected,"complex X cap must retain legacy sizing "+card);
        if(!dead) {
            var oldAi = ((PlayerControllerAi)old.getActivatingPlayer().getController()).getAi();
            var newAi = ((PlayerControllerAi)now.getActivatingPlayer().getController()).getAi();
            AiPlayDecision oldDecision = oldAi.canPlaySa(old);
            AiPlayDecision newDecision = newAi.canPlaySa(now);
            require(oldDecision == newDecision, "normal AI evaluation changed "+card+" "+oldDecision+"/"+newDecision);
            if(newDecision == AiPlayDecision.WillPlay) {
                require(Objects.equals(old.getXManaCostPaid(), now.getXManaCostPaid())
                        && now.getXManaCostPaid() != null && now.getXManaCostPaid() > 0,
                        "normal AI chose a different or nonpositive X "+card);
            }
        }
        int selected=ComputerUtilCost.setMaxXValue(now,now.getActivatingPlayer(),false);
        require(selected==expected,"later sizing changed "+card+" expected="+expected+" got="+selected);
        System.out.println("X_ELIGIBILITY "+card+" lands="+lands+" cap="+cap+" max="+expected+" after="+after);
    }
    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        for(String c:List.of("Walking Ballista","Hydroid Krasis","Goldvein Hydra","Stonecoil Serpent"))
            for(int n: new int[]{0,1,2,3,8,24})compare(c,n,null);
        compare("Walking Ballista",12,"XMax");
        compare("Walking Ballista",12,"AIXMax");
        compare("Walking Ballista",12,"XMax:2");
        compare("Walking Ballista",12,"AIXMax:3");
        System.out.println("X_ELIGIBILITY_PROBE_PASS");
        System.exit(0);
    }
}
