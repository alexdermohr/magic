package forge.harness.host;

import forge.card.CardDb;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

public final class ManaBrewEngineAdapterTest {
    private ManaBrewEngineAdapterTest() {}

    private static void rejectsCommand(final ManaBrewEngineAdapter adapter, final String request,
            final Class<? extends RuntimeException> expected, final String message) {
        try {
            EngineCommands.execute(adapter, request);
        } catch (RuntimeException error) {
            if (expected.isInstance(error) && (message == null || error.getMessage().contains(message))) {
                return;
            }
            throw new AssertionError("Unexpected recovery RPC error", error);
        }
        throw new AssertionError("Invalid recovery RPC was accepted");
    }

    private static void recoveryRpcDispatch() {
        final ManaBrewEngineAdapter adapter = new ManaBrewEngineAdapter();
        for (final String command : new String[] {
                "readDecisionJournal", "drainDecisionJournal", "exportReplayBoundary", "exportReplaySnapshot", "acknowledgeDecisionJournal", "abandonDecisionJournal"}) {
            rejectsCommand(adapter, "{\"command\":\"" + command + "\",\"sessionId\":\"missing-recovery-session\","
                    + "\"payload\":\"{}\",\"sequence\":\"0\"}",
                    IllegalArgumentException.class, "unknown sessionId");
            rejectsCommand(adapter, "{\"command\":\"" + command + "\"}",
                    IllegalArgumentException.class, "missing required field: sessionId");
        }
        rejectsCommand(adapter, "{\"command\":\"acknowledgeDecisionJournal\",\"sessionId\":\"missing-recovery-session\",\"sequence\":\"1.5\"}",
                ArithmeticException.class, null);
        rejectsCommand(adapter, "{\"command\":\"restoreReplaySnapshot\"}",
                IllegalArgumentException.class, "missing required field: payload");
        rejectsCommand(adapter, "{\"command\":\"restoreReplaySnapshot\",\"payload\":\"{\\\"version\\\":0}\"}",
                IllegalArgumentException.class, "replay snapshot version");
    }

    private static void commitBarrierAbandonment() {
        final var journal = new DecisionJournal("{}", true);
        final var entry = new com.google.gson.JsonObject();
        journal.record(0, "{}", entry, entry);
        final var done = new java.util.concurrent.CountDownLatch(1);
        final var error = new java.util.concurrent.atomic.AtomicReference<Throwable>();
        final Thread waiter = new Thread(() -> {
            try { journal.awaitAcknowledgement(); }
            catch (Throwable failure) { error.set(failure); }
            finally { done.countDown(); }
        });
        waiter.setDaemon(true);
        waiter.start();
        try {
            if (done.await(100, java.util.concurrent.TimeUnit.MILLISECONDS)) {
                throw new AssertionError("uncommitted action was released");
            }
            journal.abandonCommitBarrier();
            if (!done.await(3, java.util.concurrent.TimeUnit.SECONDS) || error.get() != null) {
                throw new AssertionError("abandon did not release live action", error.get());
            }
            for (final Runnable rejected : new Runnable[] {
                    () -> journal.read(), () -> journal.acknowledge(1), () -> journal.nextSequence(),
                    () -> new DecisionJournal("{}", false).abandonCommitBarrier()}) {
                try { rejected.run(); }
                catch (IllegalStateException expected) { continue; }
                throw new AssertionError("invalid post-abandon operation accepted");
            }
            journal.record(0, "{}", entry, entry);
            journal.awaitAcknowledgement();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new AssertionError(interrupted);
        } finally {
            journal.close();
        }
    }

    private static void nativeArtifactPin() throws java.io.IOException {
        final Path directory = Files.createTempDirectory("forge-artifact-pin");
        final Path artifact = directory.resolve("engine.so");
        try {
            Files.writeString(artifact, "loaded version");
            final byte[] pinned = GameCheckpoint.nativeArtifactDigest(() -> artifact);
            final byte[] expected = pinned.clone();
            Files.writeString(artifact, "replacement version");
            if (!Arrays.equals(expected, pinned)
                    || Arrays.equals(pinned, GameCheckpoint.nativeArtifactDigest(() -> artifact))) {
                throw new AssertionError("artifact digest did not pin the original bytes");
            }
            for (final Path invalid : new Path[] {directory, directory.resolve("missing.so")}) {
                try {
                    GameCheckpoint.nativeArtifactDigest(() -> invalid);
                    throw new AssertionError("invalid native artifact accepted");
                } catch (IllegalStateException expectedFailure) {
                    if (!expectedFailure.getMessage().contains("cannot identify native replay engine")) throw expectedFailure;
                }
            }
        } finally {
            Files.deleteIfExists(artifact);
            Files.deleteIfExists(directory);
        }
    }

    public static void main(final String[] args) throws java.io.IOException {
        nativeArtifactPin();
        recoveryRpcDispatch();
        commitBarrierAbandonment();
        final ManaBrewEngineAdapter.CardIdentity identity =
                new ManaBrewEngineAdapter.CardIdentity("Forest", "EOE", "266", true);
        final CardDb.CardRequest request = CardDb.CardRequest.fromString(
                ManaBrewEngineAdapter.cardRequest(identity));
        if (!"Forest".equals(request.cardName)
                || !"EOE".equals(request.edition)
                || !"266".equals(request.collectorNumber)
                || !request.isFoil) {
            throw new AssertionError("exact printing identity did not survive the Forge request");
        }

        final ManaBrewEngineAdapter.CardNameIndex names =
                new ManaBrewEngineAdapter.CardNameIndex() {
                    @Override
                    public boolean knowsCard(final String name) {
                        return "Lightning Bolt".equals(name);
                    }

                    @Override
                    public String cardNamePrintedAs(
                            final String setCode,
                            final String collectorNumber,
                            final String flavorName) {
                        return "FCA".equals(setCode)
                                        && "40".equals(collectorNumber)
                                        && "Thrum of the Vestige".equals(flavorName)
                                ? "Lightning Bolt"
                                : null;
                    }

                    @Override
                    public String cardNameForFlavorName(final String flavorName) {
                        return null; // empty under lazy card loading, as in the harness
                    }
                };

        final CardDb.CardRequest flavor = CardDb.CardRequest.fromString(
                ManaBrewEngineAdapter.cardRequest(
                        new ManaBrewEngineAdapter.CardIdentity(
                                "Thrum of the Vestige", "FCA", "40", false),
                        names));
        if (!"Lightning Bolt".equals(flavor.cardName)
                || !"FCA".equals(flavor.edition)
                || !"40".equals(flavor.collectorNumber)) {
            throw new AssertionError("a flavor name did not resolve to the card Forge knows: "
                    + flavor.cardName + "|" + flavor.edition + "|" + flavor.collectorNumber);
        }

        final CardDb.CardRequest mistyped = CardDb.CardRequest.fromString(
                ManaBrewEngineAdapter.cardRequest(
                        new ManaBrewEngineAdapter.CardIdentity("Lightnin Bolt", "FCA", "40", false),
                        names));
        if (!"Lightnin Bolt".equals(mistyped.cardName)) {
            throw new AssertionError("a mistyped card was swapped for the printing: "
                    + mistyped.cardName);
        }

        final CardDb.CardRequest plain = CardDb.CardRequest.fromString(
                ManaBrewEngineAdapter.cardRequest(
                        new ManaBrewEngineAdapter.CardIdentity("Lightning Bolt", "LEA", "161", false),
                        names));
        if (!"Lightning Bolt".equals(plain.cardName) || !"LEA".equals(plain.edition)) {
            throw new AssertionError("a known card name was rewritten: " + plain.cardName);
        }
    }
}
