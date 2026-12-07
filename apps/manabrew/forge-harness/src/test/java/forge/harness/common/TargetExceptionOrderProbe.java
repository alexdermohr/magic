package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.*;
import forge.game.card.Card;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.player.RegisteredPlayer;
import forge.game.spellability.SpellAbility;
import forge.game.staticability.StaticAbilityCantTarget;
import forge.game.staticability.StaticAbility;
import forge.game.staticability.StaticAbilityMode;
import forge.game.keyword.Keyword;
import forge.game.zone.ZoneType;
import forge.gui.GuiBase;
import forge.item.IPaperCard;
import forge.localinstance.properties.ForgePreferences.FPref;
import forge.model.FModel;
import java.util.ArrayList;
import java.util.List;

public final class TargetExceptionOrderProbe {
    private static int checks;
    private static Game game() {
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i=0; i<4; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-"+i,null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setRenderAbilityText(false);
        Game game = new Game(players,rules,new Match(rules,players,"TargetExceptionOrderProbe"));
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
    private static void expect(GameEntity entity,SpellAbility sa,boolean blocked,String label) {
        boolean actual=StaticAbilityCantTarget.cantTarget(entity,sa)!=null;
        if(actual!=blocked)throw new AssertionError(label+" expected blocked="+blocked+" actual="+actual);
        checks++;
        System.out.println("TARGET "+label+" blocked="+actual);
    }
    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null,prefs->{prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY,true);prefs.setPref(FPref.UI_LANGUAGE,"en-US");return null;});
        Game g=game();
        Player a=g.getPlayers().get(0), b=g.getPlayers().get(1), c=g.getPlayers().get(2);
        Card hex=load(b,"Slippery Bogle",ZoneType.Battlefield);
        Card shroud=load(b,"Nimble Mongoose",ZoneType.Battlefield);
        Card knight=load(b,"Knight of Grace",ZoneType.Battlefield);
        Card ordinary=load(b,"Grizzly Bears",ZoneType.Battlefield);
        Card leyline=load(b,"Leyline of Sanctity",ZoneType.Battlefield);
        SpellAbility white=spell(a,"Swords to Plowshares");
        SpellAbility black=spell(a,"Fatal Push");
        SpellAbility own=spell(b,"Swords to Plowshares");
        SpellAbility third=spell(c,"Swords to Plowshares");
        g.getAction().checkStaticAbilities(false);
        expect(hex,white,true,"opponent hexproof");
        expect(hex,own,false,"own hexproof");
        expect(shroud,white,true,"opponent shroud");
        expect(shroud,own,true,"own shroud");
        expect(knight,black,true,"color-specific matching hexproof");
        expect(knight,white,false,"color-specific nonmatching hexproof");
        expect(ordinary,white,false,"unrelated target");
        // Player hexproof follows the player-controller rule path.
        if(!b.hasKeyword(Keyword.HEXPROOF))throw new AssertionError("player hexproof not applied");
        SpellAbility bolt=spell(a,"Lightning Bolt");
        if(b.canBeTargetedBy(bolt))throw new AssertionError("player hexproof ignored");
        checks++;
        Card spotlight=load(a,"Glaring Spotlight",ZoneType.Battlefield);
        g.getAction().checkStaticAbilities(false);
        expect(hex,white,false,"active ignore hexproof");
        expect(knight,black,false,"active ignore colored hexproof");
        expect(hex,third,true,"ignore restricted to controller");
        expect(shroud,white,true,"ignore hexproof not shroud");
        expect(ordinary,white,false,"unrelated with ignore");
        spotlight.getController().getZone(ZoneType.Battlefield).remove(spotlight);
        g.getAction().checkStaticAbilities(false);
        expect(hex,white,true,"ignore source removed");
        // Use the ordinary engine mode for a scoped shroud exception. This
        // verifies a matching positive exception without changing card scripts.
        Card source=load(a,"Grizzly Bears",ZoneType.Battlefield);
        StaticAbility ignore=source.addStaticAbility("Mode$ IgnoreShroud | Activator$ You | ValidEntity$ Creature.OppCtrl");
        if(ignore==null || !ignore.checkConditions(StaticAbilityMode.IgnoreShroud))throw new AssertionError("shroud ignore not active");
        expect(shroud,white,false,"active ignore shroud");
        expect(shroud,third,true,"ignore shroud restricted to controller");
        expect(hex,white,true,"ignore shroud not hexproof");
        source.getCurrentState().removeStaticAbility(ignore);
        expect(shroud,white,true,"removed ignore shroud");
        // Temporary keyword removal and restoration must retain normal rules.
        Card humility=load(a,"Humility",ZoneType.Battlefield);
        g.getAction().checkStaticAbilities(false);
        expect(hex,white,false,"humility removes hexproof");
        expect(shroud,white,false,"humility removes shroud");
        humility.getController().getZone(ZoneType.Battlefield).remove(humility);
        g.getAction().checkStaticAbilities(false);
        expect(hex,white,true,"hexproof restored");
        expect(shroud,white,true,"shroud restored");
        System.out.println("TARGET_EXCEPTION_ORDER_PROBE_PASS checks="+checks);
        System.exit(0);
    }
}
