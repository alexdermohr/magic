package forge.harness.host;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

public final class EngineCommands {
    private EngineCommands() {}

    public static String execute(final ManaBrewEngineAdapter adapter, final String json) {
        final JsonObject request = JsonParser.parseString(json).getAsJsonObject();
        final String command = request.get("command").getAsString();
        final String session = request.has("sessionId") ? request.get("sessionId").getAsString() : "";
        return switch (command) {
            case "startGame" -> adapter.startGameJson(request.get("payload").getAsString());
            case "submitAction" -> adapter.submitAction(session, request.get("payload").getAsString());
            case "getPrompt" -> adapter.getPrompt(session, request.get("playerIndex").getAsInt());
            case "getSnapshot" -> adapter.getSnapshot(session, request.has("viewer") ? request.get("viewer").getAsInt() : -1);
            // Keep the native worker's private recovery RPCs aligned with Main.
            case "exportReplayBoundary" -> adapter.exportReplayBoundary(requireString(request, "sessionId"));
            case "exportReplaySnapshot" -> adapter.exportReplaySnapshot(
                    requireString(request, "sessionId"), requireString(request, "payload"));
            case "restoreReplaySnapshot" -> adapter.restoreReplaySnapshot(requireString(request, "payload"));
            case "abandonDecisionJournal" -> adapter.abandonDecisionJournal(requireString(request, "sessionId"));
            case "readDecisionJournal" -> adapter.readDecisionJournal(requireString(request, "sessionId"));
            case "acknowledgeDecisionJournal" -> adapter.acknowledgeDecisionJournal(
                    requireString(request, "sessionId"),
                    new java.math.BigDecimal(requireString(request, "sequence")).longValueExact());
            case "drainDecisionJournal" -> adapter.drainDecisionJournal(requireString(request, "sessionId"));
            case "getGameOver" -> adapter.getGameOver(session);
            case "getStateRevision" -> adapter.getStateRevision(session);
            case "drainCheckpointMetrics" -> adapter.drainCheckpointMetrics(session);
            case "drainDirectives" -> adapter.drainDirectives(session);
            case "getRewindRequest" -> adapter.getRewindRequest(session);
            case "resumeAfterFailedRewind" -> adapter.resumeAfterFailedRewind(session);
            case "replayReady" -> adapter.replayReady(session);
            case "endGame", "abortGame" -> adapter.endGameJson(session);
            default -> throw new IllegalArgumentException("unsupported engine command: " + command);
        };
    }

    private static String requireString(final JsonObject request, final String key) {
        if (!request.has(key) || request.get(key).isJsonNull()) {
            throw new IllegalArgumentException("missing required field: " + key);
        }
        return request.get(key).getAsString();
    }
}
