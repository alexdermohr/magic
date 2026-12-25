package forge.harness.host;

import com.google.common.eventbus.Subscribe;
import com.google.gson.Gson;
import forge.card.CardStateName;
import forge.game.Game;
import forge.game.GameLog;
import forge.game.GameLogEntry;
import forge.game.GameLogEntryType;
import forge.game.GameLogVerbosity;
import forge.game.card.Card;
import forge.game.event.GameEvent;
import forge.game.event.GameEventCardChangeZone;
import forge.game.event.GameEventCardForetold;
import forge.game.event.GameEventSpellAbilityCast;
import forge.game.event.GameEventSpellResolved;
import forge.game.event.GameEventTurnPhase;
import forge.game.phase.PhaseHandler;
import forge.game.phase.PhaseType;
import forge.game.player.Player;
import forge.game.zone.ZoneType;
import forge.harness.protocol.CardIdentity;
import forge.harness.common.SnapshotExtractor;
import forge.util.Localizer;

import forge.util.Localizer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Structured public projection of Forge's game log. It holds only what every seat and spectator may
 * know, decided while the event happens, so one immutable view serves all viewers.
 */
final class GameChronicle {
    private static final Pattern CARD_ID = Pattern.compile(" \\((\\d+)\\)");
    private static final Pattern PHASE_NOTE = Pattern.compile(" \\[Phase: [^\\]]*\\]$");
    private static final String HIDDEN_CARD = "a hidden card";

    private record Line(GameLogEntry source, int turn, String activePlayerId, Map<String, Object> entry) {}

    private record CardRef(String name, Map<String, Object> view) {}

    private static final Gson GSON = new Gson();

    private final Game game;
    private final List<Line> lines = new ArrayList<>();
    private final Map<Integer, CardRef> known = new HashMap<>();
    /** Cards named as each stack source was announced: its resolution may name them after they left public view. */
    private final Map<Integer, Map<Integer, CardRef>> targets = new HashMap<>();
    /** Exiles from hand, library or graveyard whose final facing is not known yet. */
    private final List<GameEventCardChangeZone> exiles = new ArrayList<>();
    private int entries;
    private String json;

    GameChronicle(final Game game) {
        this.game = game;
        game.subscribeToEvents(this);
    }

    /** Forge's own log subscriber is registered first, so its line for this event already exists. */
    @Subscribe
    public synchronized void onEvent(final GameEvent event) {
        if (event instanceof GameEventCardChangeZone) {
            final GameEventCardChangeZone move = (GameEventCardChangeZone) event;
            // A token leaves the game before the line about its end is written.
            final Card moved = move.to() != null && move.to().zoneType() == ZoneType.Battlefield
                    ? game.findById(move.card().getId()) : null;
            if (moved != null && moved.isToken() && isPublic(moved)) {
                reference(moved);
            }
            absorb(event, null);
            logExiles();
            if (isUnloggedExile(move)) {
                exiles.add(move);
            } else if (isUnloggedPublicMove(move)) {
                logMove(move, move.card(), move.card().getId());
            }
        } else if (game.getGameLog().size() != lines.size()) {
            absorb(event, null);
        }
        if (event instanceof GameEventSpellResolved || event instanceof GameEventSpellAbilityCast
                || event instanceof GameEventCardForetold || event instanceof GameEventTurnPhase) {
            logExiles();
        }
    }

    /** Forge turns a card exiled face down only after announcing the move, but before it moves another card. */
    private void logExiles() {
        for (final GameEventCardChangeZone exile : List.copyOf(exiles)) {
            final Card card = game.findById(exile.card().getId());
            final boolean named = card != null && isPublic(card);
            logMove(exile, named ? exile.card() : HIDDEN_CARD, named ? card.getId() : null);
        }
        exiles.clear();
    }

    /** The checkpoint journal shows the same log, so a hidden card's name must not enter it. */
    private void logMove(final GameEventCardChangeZone move, final Object card, final Integer disclosedCard) {
        game.getGameLog().add(GameLogEntryType.ZONE_CHANGE, Localizer.getInstance().getMessage(
                "lblLogZoneChange", card, move.to().zoneType(), move.from().zoneType()));
        absorb(move, disclosedCard);
    }

    synchronized String json() {
        absorb(null, null);
        if (!game.getStack().isResolving()) {
            logExiles();
        }
        if (json == null) {
            final Map<Integer, Map<String, Object>> turns = new LinkedHashMap<>();
            for (final Line line : lines) {
                if (line.entry == null) {
                    continue;
                }
                final Map<String, Object> turn = turns.computeIfAbsent(line.turn, number -> {
                    final Map<String, Object> created = new LinkedHashMap<>();
                    created.put("id", "turn-" + number);
                    created.put("turn", number);
                    if (line.activePlayerId != null) {
                        created.put("activePlayerId", line.activePlayerId);
                    }
                    created.put("entries", new ArrayList<Map<String, Object>>());
                    return created;
                });
                @SuppressWarnings("unchecked")
                final List<Map<String, Object>> turnEntries = (List<Map<String, Object>>) turn.get("entries");
                turnEntries.add(line.entry);
            }
            json = GSON.toJson(turns.values());
        }
        return json;
    }

    private void absorb(final GameEvent event, final Integer disclosedCard) {
        final GameLog log = game.getGameLog();
        final List<GameLogEntry> source = log.getAllEntries();
        while (!lines.isEmpty() && (lines.size() > source.size()
                || source.get(lines.size() - 1) != lines.get(lines.size() - 1).source)) {
            if (lines.remove(lines.size() - 1).entry != null) {
                entries--;
            }
            exiles.clear();
            json = null;
        }
        for (int i = lines.size(); i < source.size(); i++) {
            lines.add(line(source.get(i), event, disclosedCard));
            json = null;
        }
    }

    private Line line(final GameLogEntry source, final GameEvent event, final Integer disclosedCard) {
        final PhaseHandler handler = game.getPhaseHandler();
        final Player active = handler.getPlayerTurn();
        return new Line(source, handler.getTurn(), active == null ? null : playerId(active),
                isListed(source) ? entry(source, event, disclosedCard) : null);
    }

    /** Sideboards are private, turns are the grouping, and a land line without a card is mana upkeep. The match
     * score, the duration and the per-player turn count at the end are not events. */
    private static boolean isListed(final GameLogEntry source) {
        return GameLogVerbosity.MEDIUM.getIncludedTypes().contains(source.type())
                && source.type() != GameLogEntryType.TURN
                && source.type() != GameLogEntryType.SIDEBOARD
                && source.type() != GameLogEntryType.MATCH_RESULTS
                && !(source.type() == GameLogEntryType.GAME_OUTCOME && isStatistic(source.message()))
                && (source.type() != GameLogEntryType.LAND || source.sourceCard() != null);
    }

    private static boolean isStatistic(final String message) {
        final Localizer localizer = Localizer.getInstance();
        return message.startsWith(localizer.getMessage("lblMatchDuration") + " ")
                || message.matches(Pattern.quote(localizer.getMessage("lblTurn")) + " \\d+");
    }

    private Map<String, Object> entry(final GameLogEntry source, final GameEvent event, final Integer disclosedCard) {
        final Map<String, Map<String, Object>> cards = new LinkedHashMap<>();
        Player player = null;
        final StringBuilder text = new StringBuilder();
        final String message = PHASE_NOTE.matcher(source.message().trim()).replaceFirst("");
        final Card host = source.sourceCard() == null ? null : game.findById(source.sourceCard().getId());
        final boolean hostOnStack = source.type() == GameLogEntryType.STACK_ADD
                || source.type() == GameLogEntryType.STACK_RESOLVE;
        if (source.type() == GameLogEntryType.STACK_ADD && game.getStack().size() <= 1) {
            targets.clear();
        }
        final Map<Integer, CardRef> announced = host == null || !hostOnStack ? Map.of()
                : targets.computeIfAbsent(host.getId(), id -> new HashMap<>());
        final Matcher matcher = CARD_ID.matcher(message);
        int end = 0;
        while (matcher.find()) {
            text.append(message, end, matcher.start());
            end = matcher.end();
            final int id = Integer.parseInt(matcher.group(1));
            final Card card = game.findById(id);
            final CardRef remembered = known.get(id);
            final String name = card != null && endsWith(text, realName(card)) ? realName(card)
                    : remembered != null && endsWith(text, remembered.name) ? remembered.name : null;
            if (name == null) {
                text.append(matcher.group());
                continue;
            }
            final boolean isPublic = card == null || disclosedCard != null && disclosedCard == id
                    || hostOnStack && card == host && !card.isFaceDown() || isPublic(card);
            final CardRef target = source.type() == GameLogEntryType.STACK_RESOLVE ? announced.get(id) : null;
            if (!isPublic && target == null) {
                text.setLength(text.length() - name.length());
                text.append(HIDDEN_CARD);
                continue;
            }
            final CardRef ref = target != null ? target : card == null ? remembered : reference(card);
            if (source.type() == GameLogEntryType.STACK_ADD && host != null) {
                announced.put(id, ref);
            }
            cards.putIfAbsent((String) ref.view.get("id"), ref.view);
            if (player == null && card != null) {
                player = card.getController();
            }
        }
        text.append(message, end, message.length());
        if (host != null && !realName(host).isEmpty()) {
            if (isPublic(host) || hostOnStack && !host.isFaceDown()) {
                if (source.type() == GameLogEntryType.STACK_RESOLVE && text.indexOf(host.getName()) < 0) {
                    text.insert(0, host.getName() + ": ");
                } else if (source.type() == GameLogEntryType.STACK_RESOLVE
                        && text.toString().equals(host.getName())) {
                    text.append(" resolved");
                }
                if (text.indexOf(host.getName()) >= 0) {
                    final CardRef ref = reference(host);
                    cards.putIfAbsent((String) ref.view.get("id"), ref.view);
                }
            } else {
                final String redacted = text.toString().replace(realName(host), HIDDEN_CARD);
                text.setLength(0);
                text.append(redacted);
            }
        }
        if (host != null && player == null) {
            player = host.getController();
        }
        for (final Player candidate : game.getRegisteredPlayers()) {
            if (message.startsWith(candidate.getName() + " ") || message.startsWith("Life: " + candidate.getName() + " ")) {
                player = candidate;
            }
        }
        final Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("id", String.valueOf(++entries));
        final PhaseType phase = game.getPhaseHandler().getPhase();
        if (phase != null) {
            entry.put("step", InteractiveSnapshotExtractor.stepName(phase));
        }
        entry.put("kind", kind(source.type(), event));
        if (player != null) {
            entry.put("playerId", playerId(player));
        }
        entry.put("text", text.toString());
        if (!cards.isEmpty()) {
            entry.put("cards", List.copyOf(cards.values()));
        }
        return entry;
    }

    private static boolean endsWith(final StringBuilder text, final String name) {
        return !name.isEmpty() && text.length() >= name.length()
                && text.lastIndexOf(name) == text.length() - name.length();
    }

    /** A face-down card reports no name, but a log line written for its owner may still print it. */
    private static String realName(final Card card) {
        return card.isFaceDown() ? card.getState(CardStateName.Original).getName() : card.getName();
    }

    private static boolean isPublic(final Card card) {
        return !card.isFaceDown() && InteractiveSnapshotExtractor.shownTo(card, null);
    }

    private CardRef reference(final Card card) {
        final CardIdentity identity = InteractiveSnapshotExtractor.cardIdentity(card);
        final CardRef ref = new CardRef(card.getName(),
                Map.of("id", SnapshotExtractor.javaCardId(card), "identity", identity));
        known.put(card.getId(), ref);
        return ref;
    }

    private String playerId(final Player player) {
        return "player-" + SnapshotExtractor.playerIndex(game, player);
    }

    private static String kind(final GameLogEntryType type, final GameEvent event) {
        switch (type) {
            case STACK_ADD:
                if (event instanceof GameEventSpellAbilityCast) {
                    final GameEventSpellAbilityCast cast = (GameEventSpellAbilityCast) event;
                    return cast.sa().isSpell() ? "cast" : cast.si().isTrigger() ? "trigger" : "activate";
                }
                return "other";
            case STACK_RESOLVE: return "resolve";
            case LAND: return "land";
            case COMBAT: return "combat";
            case DAMAGE: return "damage";
            case LIFE: return "life";
            case ZONE_CHANGE: return "zoneChange";
            case DISCARD: return "discard";
            case MULLIGAN: return "mulligan";
            case GAME_OUTCOME:
            case MATCH_RESULTS: return "result";
            default: return "other";
        }
    }

    /** Forge logs only battlefield to graveyard or exile; these moves are public as well. */
    private boolean isUnloggedPublicMove(final GameEventCardChangeZone move) {
        if (move.from() == null || move.to() == null || move.card() == null) {
            return false;
        }
        final ZoneType from = move.from().zoneType();
        final ZoneType to = move.to().zoneType();
        final Card card = game.findById(move.card().getId());
        if (card == null || from == to) {
            return false;
        }
        if (from == ZoneType.Battlefield) {
            return to == ZoneType.Hand || to == ZoneType.Library || to == ZoneType.Command;
        }
        if (to == ZoneType.Battlefield) {
            return from != ZoneType.Stack && game.getStack().isResolving() && isPublic(card);
        }
        if (to == ZoneType.Command) {
            return card.isCommander() && game.getPhaseHandler().getTurn() > 0;
        }
        return from == ZoneType.Graveyard && to == ZoneType.Hand;
    }

    private static boolean isUnloggedExile(final GameEventCardChangeZone move) {
        return move.card() != null && move.from() != null && move.to() != null
                && move.to().zoneType() == ZoneType.Exile
                && (move.from().zoneType() == ZoneType.Graveyard || move.from().zoneType() == ZoneType.Library
                        || move.from().zoneType() == ZoneType.Hand);
    }
}
