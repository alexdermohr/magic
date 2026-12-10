package forge.harness.common;

import forge.StaticData;
import forge.ai.LobbyPlayerAi;
import forge.deck.Deck;
import forge.game.Game;
import forge.game.GameRules;
import forge.game.GameStage;
import forge.game.GameType;
import forge.game.Match;
import forge.game.ability.ApiType;
import forge.game.ability.AbilityUtils;
import forge.game.ability.effects.TokenEffect;
import forge.game.card.Card;
import forge.game.card.CardZoneTable;
import forge.game.card.TokenCreateTable;
import org.apache.commons.lang3.mutable.MutableBoolean;
import forge.game.card.CardCopyService;
import forge.game.card.CardCollection;
import forge.game.card.CardCollectionView;
import forge.game.card.CardLists;
import forge.game.card.CardPredicates;
import forge.game.staticability.StaticAbility;
import forge.game.staticability.StaticAbilityContinuous;
import forge.game.card.token.TokenInfo;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

public final class CardPropertyFastpathProbe {
    private static Card load(String name, Player owner, Game game) {
        IPaperCard paper = FModel.getMagicDb().getCommonCards().getCard(name);
        if (paper == null) {
            StaticData.instance().attemptToLoadCard(name);
            paper = FModel.getMagicDb().getCommonCards().getCard(name);
        }
        if (paper == null) throw new AssertionError(name);
        Card card = Card.fromPaperCard(paper, owner);
        card.setGameTimestamp(game.getNextTimestamp());
        owner.getZone(ZoneType.Battlefield).add(card);
        card.setSickness(false);
        return card;
    }

    private static void run(int amount, int cap, boolean chatterfang, boolean heavy) {
        if (cap >= 0) Game.setRunawayTokensPerEffectCap(cap);
        Game.setRunawayCardsPerTurnCap(1000);
        Game.setRunawayTriggersPerTurnCap(5000);
        MyRandom.setRandom(new Random(9472));
        List<RegisteredPlayer> players = new ArrayList<>();
        for (int i = 0; i < 4; i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-" + i, null)));
        GameRules rules = new GameRules(GameType.Commander);
        rules.addAppliedVariant(GameType.Commander);
        rules.setAiWorkLimit(20000);
        rules.setRenderAbilityText(false);
        Game game = new Game(players, rules, new Match(rules, players, "CardPropertyFastpathProbe"));
        game.setAge(GameStage.Play);
        Player player = game.getPlayers().get(0);
        for (Player p : game.getPlayers()) {
            p.setStartingLife(40);
            p.setLife(40, null);
        }
        game.getPhaseHandler().devModeSet(PhaseType.MAIN1, player);
        game.getPhaseHandler().onStackResolved();
        Card girl = load("The Unbeatable Squirrel Girl", player, game);
        Card commander = chatterfang ? load("Chatterfang, Squirrel General", player, game) : null;
        if (commander != null) player.addCommander(commander);
        SpellAbility ability = girl.getSpellAbilities().stream().filter(sa -> sa.getApi() == ApiType.Token && sa.hasParam("TokenAmount")).findFirst().orElseThrow();
        ability.setActivatingPlayer(player);
        for (int i = (chatterfang ? 2 : 1); i < amount; i++) {
            Card token = TokenInfo.getProtoType("g_1_1_squirrel", ability, player, false);
            token.setGamePieceType(forge.card.GamePieceType.TOKEN);
            token.setGameTimestamp(game.getNextTimestamp());
            player.getZone(ZoneType.Battlefield).add(token);
            token.setSickness(false);
        }
        if (heavy) {
            load("Cryptolith Rite", player, game);
            load("Jaheira, Friend of the Forest", player, game);
            load("Nadier's Nightblade", player, game);
            load("Rhystic Study", game.getPlayers().get(1), game);
            load("Ishai, Ojutai Dragonspeaker", game.getPlayers().get(1), game);
            load("Marchesa, the Black Rose", game.getPlayers().get(2), game);
        }
        game.getAction().checkStaticAbilities();
        int expected = AbilityUtils.calculateAmount(girl, ability.getParam("TokenAmount"), ability);
        if (expected != amount) throw new AssertionError("fixture expected " + amount + " actual " + expected);
        int before = player.getCardsIn(ZoneType.Battlefield).size();
        long started = System.nanoTime();
        boolean guard = false;
        try {
            new TokenEffect().resolve(ability);
        } catch (Game.RunawayGameException e) {
            guard = true;
            System.out.println("GUARD_MESSAGE " + e.getMessage());
        }
        long ms = (System.nanoTime() - started)/1000000;
        int after = player.getCardsIn(ZoneType.Battlefield).size();
        System.out.println("FINITE_TOKEN amount="+amount+" cap="+cap+" chatterfang="+chatterfang+" heavy="+heavy+" guard="+guard+" added="+(after-before)+" ms="+ms+" gameOver="+game.isGameOver());
        if (!chatterfang && amount > cap && (!guard || !game.isGameOver())) throw new AssertionError("guard missing");
        if (!chatterfang && amount <= cap && (guard || after-before != amount || game.isGameOver())) throw new AssertionError("finite resolution failed");
        if (chatterfang && !guard && (after-before != amount * 2 || game.isGameOver())) throw new AssertionError("replacement count mismatch");
        if (!chatterfang && amount > cap) {
            if (after != before) throw new AssertionError("partial effect on rejected boundary");
            return;
        }
        if (guard || game.isGameOver()) throw new AssertionError("unexpected finite effect abort");
        StringBuilder witness = new StringBuilder();
        Card token = null;
        for (Player p : game.getPlayers()) {
            witness.append(p.getId()).append(':').append(p.getLife()).append(':').append(p.getNumTokenCreatedThisTurn()).append(';');
            for (Card c : p.getCardsIn(ZoneType.Battlefield)) {
                witness.append(c.getId()).append(':').append(c.getName()).append(':').append(c.getController().getId())
                    .append(':').append(c.getOwner().getId()).append(':').append(c.getNetPower()).append(':').append(c.getNetToughness())
                    .append(':').append(c.getGamePieceType()).append(':').append(c.isTokenCard()).append(':').append(c.isTapped()).append(':')
                    .append(c.getManaAbilities().size()).append(':').append(c.getTriggers().size()).append(':').append(c.getStaticAbilities().size());
                for (SpellAbility mana : c.getManaAbilities()) witness.append(':').append(mana.getDescription());
                for (String prop : List.of("token", "tokenCreated", "!token", "YouCtrl", "YouDontCtrl", "YouOwn", "OppCtrl", "Creature"))
                    for (Player perspective : game.getPlayers())
                        witness.append(c.hasProperty(prop, perspective, girl, ability) ? '1' : '0');
                witness.append(';');
                if (token == null && c.isToken() && p == player) token = c;
            }
        }
        if (token == null || !token.hasProperty("token",player,girl,ability) || girl.hasProperty("token",player,girl,ability))
            throw new AssertionError("token identity");
        if (heavy && token.getManaAbilities().size() != 2) throw new AssertionError("granted mana abilities " + token.getManaAbilities().size());
        if (heavy) verifyStaticFilters(game, player, token);
        Player other = game.getPlayers().get(1);
        if (!token.hasProperty("YouCtrl",player,girl,ability) || token.hasProperty("YouCtrl",other,girl,ability)) throw new AssertionError("control");
        token.setPhasedOut(player);
        if (token.hasProperty("token",player,girl,ability) || token.hasProperty("YouCtrl",player,girl,ability)
                || !token.hasProperty("phasedOuttoken",player,girl,ability) || !token.hasProperty("phasedOutYouCtrl",player,girl,ability))
            throw new AssertionError("phasing");
        token.setPhasedOut(null);
        Card lki = CardCopyService.getLKICopy(token);
        game.addChangeZoneLKIInfo(lki);
        token.setController(other,game.getNextTimestamp());
        if (!token.hasProperty("YouCtrl",player,girl,ability) || token.hasProperty("YouCtrl",other,girl,ability)) throw new AssertionError("LKI control");
        game.clearChangeZoneLKIInfo();
        if (token.hasProperty("YouCtrl",player,girl,ability) || !token.hasProperty("YouCtrl",other,girl,ability)) throw new AssertionError("current control");
        token.setCastSA(ability);
        if (!token.hasProperty("token",player,girl,ability) || token.hasProperty("tokenCreated",player,girl,ability))
            throw new AssertionError("Created suffix");
        girl.setTokenCard(true);
        if (!girl.hasProperty("token",player,girl,ability)) throw new AssertionError("token-card");
        try {
            byte[] hash=java.security.MessageDigest.getInstance("SHA-256").digest(witness.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            System.out.println("STATE amount="+amount+" heavy="+heavy+" sha="+java.util.HexFormat.of().formatHex(hash));
        } catch (java.security.NoSuchAlgorithmException e) { throw new AssertionError(e); }

    }

    // Compare the local in-place filter with the old allocation-based result,
    // including the actual object identity and order, not only List.equals().
    private static void verifyStaticFilters(Game game, Player player, Card token) {
        Card lki = CardCopyService.getLKICopy(token);
        lki.setLastKnownZone(player.getZone(ZoneType.Battlefield));
        CardCollection preList = new CardCollection(lki);
        int checks = 0;
        for (Card host : player.getCardsIn(ZoneType.Battlefield)) {
            if (!List.of("Cryptolith Rite", "Jaheira, Friend of the Forest").contains(host.getName())) continue;
            for (StaticAbility st : host.getStaticAbilities()) {
                String affected = st.getParam("Affected");
                if (!"Creature.YouCtrl".equals(affected) && !"Card.token+YouCtrl".equals(affected)) continue;
                CardCollectionView ignored = st.getIgnoreEffectCards();
                try {
                    for (boolean withPreList : new boolean[]{false, true}) {
                        CardCollectionView pre = withPreList ? preList : CardCollection.EMPTY;
                        for (boolean ignore : new boolean[]{false, true}) {
                            st.setIgnoreEffectCards(ignore ? new CardCollection(token) : CardCollection.EMPTY);
                            CardCollection all = CardLists.filter(pre, CardPredicates.inZone(ZoneType.Battlefield));
                            all.addAll(game.getCardsIn(ZoneType.Battlefield));
                            CardCollection expected = CardLists.getValidCards(all, st.getParam("Affected"), player, host, st);
                            expected.removeAll(st.getIgnoreEffectCards());
                            CardCollectionView actual = StaticAbilityContinuous.getAffectedCards(st, pre);
                            if (actual.size() != expected.size()) throw new AssertionError("static filter size");
                            for (int i = 0; i < expected.size(); i++) {
                                if (actual.get(i) != expected.get(i)) throw new AssertionError("static filter identity/order at " + i);
                            }
                            if (withPreList && !ignore && (actual.isEmpty() || actual.getFirst() != lki))
                                throw new AssertionError("prelist precedence");
                            if (ignore && actual.contains(token)) throw new AssertionError("ignored token");
                            checks++;
                        }
                    }
                } finally {
                    st.setIgnoreEffectCards(ignored);
                }
            }
        }
        if (checks != 8) throw new AssertionError("static filter fixture checks " + checks);
        System.out.println("STATIC_FILTER_ORDER_IDENTITY_PASS " + checks);
    }

    private static final class TokenCellGuardProbe extends TokenEffect {
        static void applyBatch(TokenCreateTable batch, CardZoneTable trigger, SpellAbility sa) {
            new TokenCellGuardProbe().makeTokenTable(batch,false,trigger,new MutableBoolean(false),sa);
        }

        private static void run(int a, int b) {
            run(a,b,100,1000);
        }
        private static int used(Game game) {
            try {
                var field=Game.class.getDeclaredField("cardsCreatedThisTurn");
                field.setAccessible(true);
                return field.getInt(game);
            } catch (ReflectiveOperationException e) { throw new AssertionError(e); }
        }
        private static void run(int a, int b, int cellCap, int remaining) {
            if (cellCap >= 0) Game.setRunawayTokensPerEffectCap(cellCap);
            Game.setRunawayCardsPerTurnCap(1000);
            Game.setRunawayTriggersPerTurnCap(5000);
            MyRandom.setRandom(new Random(9472));
            List<RegisteredPlayer> players = new ArrayList<>();
            for (int i=0;i<4;i++) players.add(new RegisteredPlayer(new Deck()).setPlayer(new LobbyPlayerAi("player-"+i,null)));
            GameRules rules=new GameRules(GameType.Commander);
            rules.addAppliedVariant(GameType.Commander);
            rules.setRenderAbilityText(false);
            Game game=new Game(players,rules,new Match(rules,players,"TokenCellGuardProbe"));
            game.setAge(GameStage.Play);
            Player p=game.getPlayers().get(0), q=game.getPlayers().get(1);
            for(Player pl:game.getPlayers()){pl.setStartingLife(40);pl.setLife(40,null);}
            game.getPhaseHandler().devModeSet(PhaseType.MAIN1,p);
            game.getPhaseHandler().onStackResolved();
            String name="The Unbeatable Squirrel Girl";
            StaticData.instance().attemptToLoadCard(name);
            IPaperCard paper=FModel.getMagicDb().getCommonCards().getCard(name);
            Card host=Card.fromPaperCard(paper,p);
            host.setGameTimestamp(game.getNextTimestamp());p.getZone(ZoneType.Battlefield).add(host);
            SpellAbility sa=host.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Token&&x.hasParam("TokenAmount")).findFirst().orElseThrow();
            sa.setActivatingPlayer(p);
            Card pa=TokenInfo.getProtoType("g_1_1_squirrel",sa,p,false);
            Card pb=TokenInfo.getProtoType("g_1_1_squirrel",sa,q,false);
            pa.setTokenSpawningAbility(sa);pb.setTokenSpawningAbility(sa);
            TokenCreateTable table=new TokenCreateTable();
            table.put(p,pa,a);table.put(q,pb,b);
            if(table.cellSet().iterator().next().getRowKey()!=p)throw new AssertionError("fixture order");
            game.getAction().checkStaticAbilities();
            int beforeP=p.getCardsIn(ZoneType.Battlefield).size(),beforeQ=q.getCardsIn(ZoneType.Battlefield).size();
            CardZoneTable trigger=new CardZoneTable();
            int usedBefore=used(game);
            Game.setRunawayCardsPerTurnCap(usedBefore+remaining);
            long total=(long)Math.max(0,a)+Math.max(0,b);
            // Repeated admission checks must not debit an already-accounted
            // allocation budget. The actual table check stays in makeTokenTable.
            if(total<=remaining && (cellCap<=0 || (a<=cellCap && b<=cellCap))) {
                // Maven first compiles this probe against the clean Forge
                // reference jar. The actual batch run MUST use the patched API.
                // Resolve it at execution, not at clean test compilation.
                try {
                    var admission = Game.class.getMethod("recordTokenBatchRequest", long.class);
                    admission.invoke(game, total);
                    admission.invoke(game, total);
                } catch (ReflectiveOperationException failure) {
                    throw new AssertionError("Patched batch admission API required", failure);
                }
                if(used(game)!=usedBefore)throw new AssertionError("admission double charged");
            }
            game.getStack().freezeStack(null);
            boolean guard=false;
            try{
                new TokenCellGuardProbe().makeTokenTable(table,false,trigger,new MutableBoolean(false),sa);
                trigger.triggerChangesZoneAll(game,sa);
            }catch(Game.RunawayGameException ex){guard=true;System.out.println("GUARD "+ex.getMessage());}
            int dp=p.getCardsIn(ZoneType.Battlefield).size()-beforeP,dq=q.getCardsIn(ZoneType.Battlefield).size()-beforeQ;
            System.out.println("CELL a="+a+" b="+b+" guard="+guard+" added="+dp+","+dq+" gameOver="+game.isGameOver()+" created="+p.getNumTokenCreatedThisTurn()+","+q.getNumTokenCreatedThisTurn());
            boolean rejected=(cellCap>0&&(a>cellCap||b>cellCap))||total>remaining;
            if(guard!=rejected||game.isGameOver()!=rejected)throw new AssertionError("guard status");
            int expectedP=rejected?0:a;
            int expectedQ=rejected?0:b;
            if(dp!=expectedP||dq!=expectedQ||p.getNumTokenCreatedThisTurn()!=expectedP||q.getNumTokenCreatedThisTurn()!=expectedQ)
                throw new AssertionError("cell state");
            if(!rejected && used(game)-usedBefore!=total)
                throw new AssertionError("allocation delta "+(used(game)-usedBefore)+" expected "+total);
            System.out.println("BATCH_WITNESS a="+a+" b="+b+" cellCap="+cellCap
                +" remaining="+remaining+" requested="+total+" guard="+guard
                +" added="+dp+","+dq+" allocated="+(used(game)-usedBefore));
            if(!rejected)game.getStack().unfreezeStack();
        }
    }

    private static void cumulativeBatches() {
        Game game=EtbReplacementProbe.game();
        Game.setRunawayTokensPerEffectCap(0);
        Player p=game.getPlayers().get(0);
        Card host=EtbReplacementProbe.load(game,0,"The Unbeatable Squirrel Girl",ZoneType.Battlefield);
        SpellAbility sa=host.getSpellAbilities().stream().filter(x->x.getApi()==ApiType.Token&&x.hasParam("TokenAmount")).findFirst().orElseThrow();
        sa.setActivatingPlayer(p);
        Card proto=TokenInfo.getProtoType("g_1_1_squirrel",sa,p,false);
        proto.setTokenSpawningAbility(sa);
        game.getAction().checkStaticAbilities();
        game.getTriggerHandler().resetActiveTriggers();
        game.copyLastState();
        game.getTriggerHandler().clearWaitingTriggers();
        game.getStack().freezeStack(null);
        int start=TokenCellGuardProbe.used(game);
        Game.setRunawayCardsPerTurnCap(start+264);
        for(int i=0;i<2;i++){
            TokenCreateTable batch=new TokenCreateTable();
            batch.put(p,proto,132);
            CardZoneTable trigger=new CardZoneTable();
            TokenCellGuardProbe.applyBatch(batch,trigger,sa);
            trigger.triggerChangesZoneAll(game,sa);
            if(game.isGameOver()||p.getNumTokenCreatedThisTurn()!=(i+1)*132) throw new AssertionError("finite repeated batch");
        }
        if(TokenCellGuardProbe.used(game)-start!=264) throw new AssertionError("cumulative allocation debit");
        // An optional continuation consumes the remaining budget only if taken.
        int before=p.getCardsIn(ZoneType.Battlefield).size();
        if(game.isGameOver()) throw new AssertionError("stopping after finite repeated batches must remain possible");
        TokenCreateTable extra=new TokenCreateTable();extra.put(p,proto,1);
        boolean guarded=false;
        try {
            TokenCellGuardProbe.applyBatch(extra,new CardZoneTable(),sa);
        } catch(Game.RunawayGameException ex){
            guarded=ex.getMessage().contains("cards created or requested by token batch");
        }
        if(!guarded||!game.isGameOver()||p.getCardsIn(ZoneType.Battlefield).size()!=before)
            throw new AssertionError("continued optional allocation exceeded budget or partially entered");
        System.out.println("CUMULATIVE_BATCH_BUDGET_PASS allocated=264 rejectedAdditional=1");
    }

    public static void main(String[] args) {
        GuiBase.setInterface(new HeadlessGuiBase(args[0]));
        FModel.initialize(null, prefs -> {
            prefs.setPref(FPref.LOAD_CARD_SCRIPTS_LAZILY, true);
            prefs.setPref(FPref.UI_LANGUAGE, "en-US");
            return null;
        });
        if (args.length > 1 && args[1].equals("remaining-budget")) {
            // No call to the cell-cap setter before these cases: actual default.
            TokenCellGuardProbe.run(132,132,-1,264);
            TokenCellGuardProbe.run(398,398,-1,796);
            TokenCellGuardProbe.run(398,398,-1,795);
            TokenCellGuardProbe.run(1001,1,-1,1000);
            TokenCellGuardProbe.run(Integer.MAX_VALUE,Integer.MAX_VALUE,-1,1000);
            run(132,-1,true,true);
            cumulativeBatches();
            // Compatibility of an explicit positive cap, and exact budget mode.
            TokenCellGuardProbe.run(101,1,100,1000);
            TokenCellGuardProbe.run(132,132,0,264);
            TokenCellGuardProbe.run(132,132,0,263);
            System.out.println("REMAINING_TOKEN_BUDGET_PASS");
            System.exit(0);
        }
        if (args.length > 1 && args[1].equals("batch")) {
            TokenCellGuardProbe.run(2,3,100,5);
            TokenCellGuardProbe.run(101,1,100,1000);
            TokenCellGuardProbe.run(1,101,100,1000);
            TokenCellGuardProbe.run(99,99,100,197);
            TokenCellGuardProbe.run(132,132,0,264);
            TokenCellGuardProbe.run(132,132,0,263);
            TokenCellGuardProbe.run(1,132,0,132);
            TokenCellGuardProbe.run(Integer.MAX_VALUE,Integer.MAX_VALUE,0,1000);
            System.out.println("FINITE_BATCH_ADMISSION_PASS");
            System.exit(0);
        }
        if (args.length > 1) {
            // Explicit isolated performance experiment only; never change runtime caps.
            boolean heavy = args[1].equals("heavy");
            for (int rep=0; rep<3; rep++)
                for (int size : List.of(33, 66, 132))
                    run(size, 160, true, heavy);
            System.out.println("TOKEN_BOARD_PROFILE_PASS");
        } else {
            // Deterministic acceptance, not a timing gate. Actual host cap remains 100.
            run(33, 100, true, false);
            run(66, 100, true, true);
            run(100, 100, false, false);
            run(101, 100, false, false);
            TokenCellGuardProbe.run(2, 3);
            TokenCellGuardProbe.run(101, 1);
            TokenCellGuardProbe.run(1, 101);
            System.out.println("CELL_PREFLIGHT_PASS");
            System.out.println("CARD_PROPERTY_FASTPATH_PROBE_PASS");
        }
        System.exit(0);
    }
}

