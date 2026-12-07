package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.ai.ComputerUtilCard;
import forge.ai.PlayerControllerAi;
import forge.game.ability.ApiType;
import forge.game.ability.effects.PumpAllEffect;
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

public final class PumpAllTargetabilityProbe {
    private static Game game() {
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i=0; i<4; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-"+i,null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setRenderAbilityText(false);
        Game game = new Game(players,rules,new Match(rules,players,"PumpAllTargetabilityProbe"));
        game.setAge(GameStage.Play);
        for (Player p: game.getPlayers()) { p.setStartingLife(40); p.setLife(40,null); }
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1,game.getPlayers().get(0));
        return game;
    }
    private static Card load(Player player, String name, ZoneType zone) {
        Game game=player.getGame();
        IPaperCard paper=FModel.getMagicDb().getCommonCards().getCard(name);
        if(paper==null){ StaticData.instance().attemptToLoadCard(name); paper=FModel.getMagicDb().getCommonCards().getCard(name); }
        if(paper==null)throw new AssertionError(name);
        Card card=Card.fromPaperCard(paper,player);
        card.setGameTimestamp(game.getNextTimestamp());
        player.getZone(zone).add(card);
        return card;
    }
    private static SpellAbility spell(Player p,String name) {
        SpellAbility sa=load(p,name,ZoneType.Hand).getFirstSpellAbility();
        sa.setActivatingPlayer(p);
        return sa;
    }
    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        Game g=game();
        Player a=g.getPlayers().get(0);
        Card shroud=load(a,"Nimble Mongoose",ZoneType.Battlefield);
        shroud.setSickness(false);
        SpellAbility all=spell(a,"Overwhelming Stampede");
        SpellAbility one=spell(a,"Giant Growth");
        g.getAction().checkStaticAbilities(false);
        if(all.getApi()!=ApiType.PumpAll || all.usesTargeting() || !one.usesTargeting())throw new AssertionError("incorrect card fixture");
        if(shroud.canBeTargetedBy(all) || shroud.canBeTargetedBy(one))throw new AssertionError("shroud not active");
        boolean allDecision=ComputerUtilCard.shouldPumpCard(a,all,shroud,1,1,List.of("Trample"),true);
        boolean oneDecision=ComputerUtilCard.shouldPumpCard(a,one,shroud,3,3,List.of(),true);
        var normal=((PlayerControllerAi)a.getController()).getAi().canPlaySa(all);
        System.out.println("SHROUD_PUMP_AI all="+allDecision+" targeted="+oneDecision+" normal="+normal);
        // Phasing is not targeting protection. It must still exclude a card.
        shroud.setPhasedOut(a);
        if(ComputerUtilCard.shouldPumpCard(a,all,shroud,1,1,List.of("Trample"),true))
            throw new AssertionError("phased-out creature counted");
        shroud.setPhasedOut(null);
        if(!ComputerUtilCard.shouldPumpCard(a,all,shroud,1,1,List.of("Trample"),true))
            throw new AssertionError("phased-in creature not counted");
        int before=shroud.getNetPower();
        new PumpAllEffect().resolve(all);
        int after=shroud.getNetPower();
        System.out.println("ACTUAL_UNTARGETED_EFFECT before="+before+" after="+after);
        if(after<=before)throw new AssertionError("untargeted pump effect did not affect shrouded creature");
        if(oneDecision)throw new AssertionError("targeted pump incorrectly approved shroud");
        if(!allDecision || !normal.willingToPlay())throw new AssertionError("global buff still rejected");
        System.out.println("PUMPALL_TARGETABILITY_FIX_PASS");
        System.exit(0);
    }
}
