package forge.harness.host;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import com.google.gson.stream.JsonWriter;
import forge.game.card.Card;
import forge.game.player.Player;
import forge.game.zone.ZoneType;
import forge.localinstance.properties.ForgePreferences;
import forge.model.FModel;

import java.io.IOException;
import java.io.StringWriter;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.Map;

final class GameCheckpoint {
    // One committed decision may cover a long bot turn; the restore RPC has its own total deadline.
    static final long STEP_TIMEOUT_SECONDS = 300;

    private GameCheckpoint() {}

    static JsonObject verification(final ManaBrewInteractiveSession session, final ReplayRandom rng,
            final java.util.function.Function<byte[], byte[]> witnessHasher) {
        final JsonObject state = new JsonObject();
        final JsonArray views = new JsonArray();
        for (int seat = -1; seat < session.getGame().getRegisteredPlayers().size(); seat++) {
            final JsonObject view = session.verificationView(seat);
            view.remove("checkpoints");
            view.remove("restoreVote");
            view.remove("snapshotRecording");
            view.remove("decisionHistory");
            views.add(view);
        }
        state.add("views", views);
        final JsonArray zones = new JsonArray();
        for (final Player player : session.getGame().getRegisteredPlayers()) {
            for (final ZoneType zone : ZoneType.values()) {
                final JsonArray cards = new JsonArray();
                for (final Card card : player.getCardsIn(zone)) {
                    final JsonObject identity = new JsonObject();
                    identity.addProperty("id", card.getId());
                    identity.addProperty("name", card.getName());
                    identity.addProperty("foil", card.getPaperCard() != null && card.getPaperCard().isFoil());
                    identity.addProperty("state", card.getCurrentStateName().name());
                    identity.addProperty("paper", card.getPaperCard() == null ? "" :
                            card.getPaperCard().getName() + "|" + card.getPaperCard().getEdition()
                                    + "|" + card.getPaperCard().getCollectorNumber());
                    cards.add(identity);
                }
                zones.add(cards);
            }
        }
        state.add("zones", zones);
        final JsonObject verification = new JsonObject();
        verification.addProperty("state", digest(canonicalJson(state).getBytes(StandardCharsets.UTF_8), witnessHasher));
        if (Boolean.getBoolean("manabrew.replay.debugWitness")) {
            // Diagnostic digests only, never card names, hidden zones or RNG values.
            verification.addProperty("viewDigest",
                    digest(canonicalJson(views).getBytes(StandardCharsets.UTF_8), witnessHasher));
            verification.addProperty("zoneDigest",
                    digest(canonicalJson(zones).getBytes(StandardCharsets.UTF_8), witnessHasher));
        }
        verification.addProperty("rng", rng.position());
        return verification;
    }

    static String capture(final ManaBrewInteractiveSession session, final String start,
            final long nextSequence, final JsonObject history) {
        final JsonObject snapshot = new JsonObject();
        snapshot.addProperty("version", 1);
        snapshot.addProperty("nextSequence", nextSequence);
        if (history != null) {
            validateHistory(history);
            if (!start.equals(history.get("startRequest").getAsString())
                    || history.getAsJsonArray("entries").size() != nextSequence - 1) {
                throw new IllegalArgumentException("snapshot history does not reach this decision boundary");
            }
            snapshot.add("journal", history.deepCopy());
        }
        snapshot.add("prompt", JsonParser.parseString(session.getLatestPromptJson()));
        snapshot.add("verification", session.replayVerification());
        return snapshot.toString();
    }

    static String withIdentity(final String snapshot, final String identity) {
        final JsonObject root = JsonParser.parseString(snapshot).getAsJsonObject();
        root.addProperty("identity", identity);
        return root.toString();
    }

    static String restore(final ManaBrewEngineAdapter adapter, final String json) {
        final JsonObject snapshot = JsonParser.parseString(json).getAsJsonObject();
        if (snapshot.get("version").getAsInt() != 1
                || !adapter.replayIdentity().equals(snapshot.get("identity").getAsString())) {
            throw new IllegalArgumentException("replay snapshot version or engine/assets/preferences identity mismatch");
        }
        final JsonObject history = snapshot.getAsJsonObject("journal");
        validateHistory(history);
        if (new java.math.BigDecimal(snapshot.get("nextSequence").getAsString()).longValueExact()
                != (long) history.getAsJsonArray("entries").size() + 1) {
            throw new IllegalArgumentException("snapshot boundary does not match journal length");
        }
        final String start = history.get("startRequest").getAsString();
        final String sessionId = JsonParser.parseString(start).getAsJsonObject().get("gameId").getAsString();
        final String handle = adapter.startGameJson(start);
        try {
            final JsonObject manifest = JsonParser.parseString(adapter.readDecisionJournal(sessionId)).getAsJsonObject();
            if (!start.equals(manifest.get("startRequest").getAsString())) {
                throw new IllegalStateException("replay manifest mismatch");
            }
            final boolean commitBarrier = manifest.has("commitBarrier") && manifest.get("commitBarrier").getAsBoolean();
            adapter.acknowledgeDecisionJournal(sessionId, 0);
            for (final JsonElement value : history.getAsJsonArray("entries")) {
                final JsonObject entry = value.getAsJsonObject();
                final long sequence = entry.get("sequence").getAsLong();
                // With a commit barrier the game thread records the full pre-action
                // witness and waits for ACK before applying the queued action.
                // Without it, verify the boundary before submitting the action.
                if (!commitBarrier) {
                    final JsonObject before = JsonParser.parseString(adapter.replayBoundary(sessionId)).getAsJsonObject();
                    if (before.get("nextSequence").getAsLong() != sequence) {
                        throw new IllegalStateException("replay boundary sequence mismatch");
                    }
                    requireEqual(entry.get("prompt"), before.get("prompt"), "prompt", sequence);
                    requireEqual(entry.get("verification"), before.get("verification"), "state/RNG", sequence);
                }
                adapter.submitAction(sessionId, entry.get("action").toString());
                final long deadline = System.nanoTime() + STEP_TIMEOUT_SECONDS * 1_000_000_000L;
                JsonObject batch;
                while (true) {
                    final String raw = adapter.readDecisionJournal(sessionId);
                    if (!raw.isEmpty()) {
                        batch = JsonParser.parseString(raw).getAsJsonObject();
                        if (batch.has("unavailableReason") || !batch.getAsJsonArray("entries").isEmpty()) break;
                    }
                    awaitProgress(adapter, sessionId, deadline, sequence);
                }
                final JsonArray expected = new JsonArray();
                expected.add(entry);
                requireEqual(expected, batch.get("entries"), "consumption", sequence);
                adapter.acknowledgeDecisionJournal(sessionId, sequence);
            }
            final JsonObject actual = JsonParser.parseString(adapter.exportReplaySnapshot(sessionId, history.toString())).getAsJsonObject();
            requireEqual(snapshot.get("prompt"), actual.get("prompt"), "terminal prompt", history.getAsJsonArray("entries").size());
            requireEqual(snapshot.get("verification"), actual.get("verification"), "terminal state/RNG", history.getAsJsonArray("entries").size());
            return handle;
        } catch (RuntimeException error) {
            try {
                adapter.endGame(sessionId);
            } catch (RuntimeException cleanup) {
                error.addSuppressed(cleanup);
            }
            throw error;
        }
    }

    static void validateHistory(final JsonObject history) {
        if (history.get("version").getAsInt() != 2 || history.has("unavailableReason")) {
            throw new IllegalArgumentException("unsupported or invalidated decision journal");
        }
        final JsonObject start = JsonParser.parseString(history.get("startRequest").getAsString()).getAsJsonObject();
        if (!start.has("decisionJournal") || !start.get("decisionJournal").getAsBoolean()) {
            throw new IllegalArgumentException("snapshot requires a journaled start");
        }
        long sequence = 0;
        for (final JsonElement value : history.getAsJsonArray("entries")) {
            final JsonObject entry = value.getAsJsonObject();
            if (new java.math.BigDecimal(entry.get("sequence").getAsString()).longValueExact() != ++sequence
                    || !entry.has("verification") || !entry.has("prompt") || !entry.has("action")) {
                throw new IllegalArgumentException("invalid journal entry at decision " + sequence);
            }
            final int player = new java.math.BigDecimal(entry.get("playerIndex").getAsString()).intValueExact();
            if (player < 0 || !entry.getAsJsonObject("prompt").get("decidingPlayerId").getAsString().equals("player-" + player)) {
                throw new IllegalArgumentException("journal player mismatch at decision " + sequence);
            }
        }
    }

    private static JsonElement authoritativeReplayEvidence(final JsonElement value, final String kind) {
        if (value == null) return null;
        if (kind.contains("state/RNG") && value.isJsonObject()) {
            final JsonObject required = value.getAsJsonObject().deepCopy();
            required.remove("viewDigest");
            required.remove("zoneDigest");
            return required;
        }
        if ("consumption".equals(kind) && value.isJsonArray()) {
            final JsonArray required = new JsonArray();
            for (final JsonElement item : value.getAsJsonArray()) {
                if (!item.isJsonObject()) {
                    required.add(item);
                    continue;
                }
                final JsonObject entry = item.getAsJsonObject().deepCopy();
                if (entry.has("verification")) {
                    entry.add("verification", authoritativeReplayEvidence(entry.get("verification"), "state/RNG"));
                }
                required.add(entry);
            }
            return required;
        }
        return value;
    }

    static void requireEqual(final JsonElement expected, final JsonElement actual,
            final String kind, final long sequence) {
        final JsonElement requiredExpected = authoritativeReplayEvidence(expected, kind);
        final JsonElement requiredActual = authoritativeReplayEvidence(actual, kind);
        if (requiredExpected == null || !requiredExpected.equals(requiredActual)) {
            if (kind.contains("state/RNG") && expected != null && actual != null
                    && expected.isJsonObject() && actual.isJsonObject()) {
                // Diagnose without revealing hands, libraries, RNG values or state hashes.
                final JsonObject left = expected.getAsJsonObject();
                final JsonObject right = actual.getAsJsonObject();
                final boolean sameState = java.util.Objects.equals(left.get("state"), right.get("state"));
                final boolean sameRng = java.util.Objects.equals(left.get("rng"), right.get("rng"));
                final String breakdown = left.has("viewDigest") && right.has("viewDigest")
                        ? ", views=" + (java.util.Objects.equals(left.get("viewDigest"), right.get("viewDigest"))
                                ? "equal" : "different")
                        + ", zones=" + (java.util.Objects.equals(left.get("zoneDigest"), right.get("zoneDigest"))
                                ? "equal" : "different")
                        : "";
                throw new IllegalStateException(kind + " divergence at decision " + sequence
                        + " (state=" + (sameState ? "equal" : "different")
                        + ", rng=" + (sameRng ? "equal" : "different") + breakdown + ")");
            }
            throw new IllegalStateException(kind + " divergence at decision " + sequence);
        }
    }

    private static void awaitProgress(final ManaBrewEngineAdapter adapter, final String sessionId,
            final long deadline, final long sequence) {
        if (Boolean.parseBoolean(adapter.getGameOver(sessionId)) || System.nanoTime() >= deadline) {
            throw new IllegalStateException("replay stopped at decision " + sequence);
        }
        try {
            Thread.sleep(1);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("replay interrupted", error);
        }
    }

    static String identity(final String assetsDir) {
        try {
            final Path engine = Path.of(GameCheckpoint.class.getProtectionDomain().getCodeSource().getLocation().toURI());
            final Path forgeArtifact = Path.of(forge.game.Game.class.getProtectionDomain().getCodeSource().getLocation().toURI());
            if (!Files.isRegularFile(engine) || !engine.equals(forgeArtifact)) {
                throw new IllegalArgumentException("replay snapshots require the packaged harness jar");
            }
            final MessageDigest hash = MessageDigest.getInstance("SHA-256");
            hashTree(hash, engine);
            return environmentIdentity(assetsDir, hash);
        } catch (Exception error) {
            throw new IllegalStateException("cannot identify replay engine", error);
        }
    }

    static byte[] nativeArtifactDigest(final java.util.function.Supplier<Path> replayArtifact) {
        try {
            final Path engine = replayArtifact.get().toRealPath();
            if (!Files.isRegularFile(engine)) {
                throw new IllegalArgumentException("native replay requires the loaded engine library");
            }
            final MessageDigest hash = MessageDigest.getInstance("SHA-256");
            hashTree(hash, engine);
            return hash.digest();
        } catch (Exception error) {
            throw new IllegalStateException("cannot identify native replay engine", error);
        }
    }

    static String nativeIdentity(final String assetsDir, final byte[] artifactDigest) {
        try {
            final MessageDigest hash = MessageDigest.getInstance("SHA-256");
            hash.update("native-v2\n".getBytes(StandardCharsets.UTF_8));
            hash.update(artifactDigest);
            return environmentIdentity(assetsDir, hash);
        } catch (Exception error) {
            throw new IllegalStateException("cannot identify native replay environment", error);
        }
    }

    private static String environmentIdentity(final String assetsDir, final MessageDigest hash) throws Exception {
        hashTree(hash, Path.of(assetsDir, "res"));
        for (final ForgePreferences.FPref pref : ForgePreferences.FPref.values()) {
            hash.update((pref.name() + "=" + FModel.getPreferences().getPref(pref) + "\n").getBytes(StandardCharsets.UTF_8));
        }
        return HexFormat.of().formatHex(hash.digest());
    }

    private static void hashTree(final MessageDigest hash, final Path root) throws Exception {
        try (final var paths = Files.walk(root)) {
            for (final Path path : paths.sorted().toList()) {
                if (Files.isSymbolicLink(path)) throw new IllegalArgumentException("replay assets must not contain symlinks");
                if (!Files.isRegularFile(path)) continue;
                final byte[] name = root.relativize(path).toString().replace('\\', '/').getBytes(StandardCharsets.UTF_8);
                hash.update(java.nio.ByteBuffer.allocate(4).putInt(name.length).array());
                hash.update(name);
                final MessageDigest content = MessageDigest.getInstance("SHA-256");
                try (final var input = Files.newInputStream(path)) {
                    final byte[] buffer = new byte[65536];
                    int count;
                    while ((count = input.read(buffer)) != -1) content.update(buffer, 0, count);
                }
                hash.update(content.digest());
            }
        }
    }

    static String digest(final byte[] bytes,
            final java.util.function.Function<byte[], byte[]> witnessHasher) {
        final byte[] hash = witnessHasher.apply(bytes);
        if (hash == null || hash.length != 32) {
            throw new IllegalStateException("invalid SHA-256 witness digest length");
        }
        return HexFormat.of().formatHex(hash);
    }

    static byte[] sha256(final byte[] bytes) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    // Preserve the established canonical byte representation without cloning
    // the entire JSON tree. Keep every view, key, array order and primitive.
    static String canonicalJson(final JsonElement value) {
        final StringWriter text = new StringWriter();
        try (JsonWriter writer = new JsonWriter(text)) {
            // Match JsonElement.toString(): lenient primitive formatting,
            // no HTML escaping, serialize nulls, compact output.
            writer.setLenient(true);
            writeCanonical(value, writer);
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
        return text.toString();
    }

    private static void writeCanonical(final JsonElement value, final JsonWriter writer)
            throws IOException {
        if (value.isJsonObject()) {
            final var entries = new ArrayList<>(value.getAsJsonObject().entrySet());
            entries.sort(Map.Entry.comparingByKey());
            writer.beginObject();
            for (final var entry : entries) {
                writer.name(entry.getKey());
                writeCanonical(entry.getValue(), writer);
            }
            writer.endObject();
        } else if (value.isJsonArray()) {
            writer.beginArray();
            for (final JsonElement entry : value.getAsJsonArray()) {
                writeCanonical(entry, writer);
            }
            writer.endArray();
        } else if (value.isJsonNull()) {
            writer.nullValue();
        } else {
            final JsonPrimitive primitive = value.getAsJsonPrimitive();
            if (primitive.isNumber()) {
                writer.value(primitive.getAsNumber());
            } else if (primitive.isBoolean()) {
                writer.value(primitive.getAsBoolean());
            } else {
                writer.value(primitive.getAsString());
            }
        }
    }
}
