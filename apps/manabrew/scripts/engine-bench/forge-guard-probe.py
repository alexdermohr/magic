#!/usr/bin/env python3
"""Generate diagnostic-only Java overlays for Forge's runaway guard.
Never modify the pinned Forge tree or change a guard, a decision, or its outcome.
The caller compiles the generated sources into a disposable harness JAR.
"""
import argparse
from pathlib import Path

BASE = Path("forge-game/src/main/java")
PACKAGE = BASE / "forge/game"

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"expected exactly one diagnostic anchor: {old!r}")
    return text.replace(old, new, 1)

def overlay(src, dst, rel, edits):
    path = PACKAGE / rel
    text = (src / path).read_text()
    for old, new in edits:
        text = replace_once(text, old, new)
    target = dst / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("forge", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    helper = args.out / PACKAGE / "GuardProbe.java"
    helper.parent.mkdir(parents=True)
    helper.write_text("""package forge.game;

import forge.game.ability.AbilityKey;
import forge.game.card.Card;
import forge.game.card.TokenCreateTable;
import forge.game.spellability.SpellAbility;
import java.util.Map;

/** Private, single-run benchmark overlay; never packaged in the release build. */
public final class GuardProbe {
    private static final int LIMIT = 30000;
    private static int lines;

    public static boolean enabled(Game g) {
        int turn = g.getPhaseHandler().getTurn();
        return (turn == 24 || turn == 40) && lines < LIMIT;
    }

    private static String safe(String value) {
        if (value == null) return "-";
        String s = value.replace('\\n', ' ').replace('\\r', ' ').replace('\\t', ' ');
        return s.length() > 160 ? s.substring(0, 160) : s;
    }

    public static String card(Object value) {
        if (value instanceof Card c) return c.getId() + ":" + safe(c.getName());
        if (value instanceof SpellAbility sa) return card(sa.getHostCard()) + ":" + sa.getApi();
        return "-";
    }

    public static String params(Map<AbilityKey, Object> p) {
        return "card=" + card(p.get(AbilityKey.Card))
            + "\\tcause=" + card(p.get(AbilityKey.Cause))
            + "\\tability=" + card(p.get(AbilityKey.SpellAbility))
            + "\\tkeys=" + p.keySet();
    }

    public static void log(Game game, String kind, String detail) {
        if (!enabled(game)) return;
        int n = ++lines;
        System.err.println("GUARD_PROBE\\t" + n + "\\t" + game.getPhaseHandler().getTurn()
            + "\\t" + kind + "\\t" + detail);
        if (n == LIMIT) System.err.println("GUARD_PROBE_LIMIT");
    }

    public static void tokens(Game game, String kind, SpellAbility sa, TokenCreateTable table) {
        if (!enabled(game)) return;
        // Bound each line independently; omit no counts from the normal small tables.
        int n = 0;
        for (var c : table.cellSet()) {
            if (++n > 64 || !enabled(game)) {
                log(game, kind, "table-truncated");
                break;
            }
            log(game, kind, "source=" + card(sa) + "\\tprototype="
                + card(c.getColumnKey()) + "\\tcreator=" + c.getRowKey().getId()
                + "\\tcount=" + c.getValue());
        }
    }

    private GuardProbe() {}
}
""")
    overlay(args.forge, args.out, "trigger/TriggerHandler.java", [
        ("            game.recordTriggerFired();",
         "            if (forge.game.GuardProbe.enabled(game)) forge.game.GuardProbe.log(game, \"queue\", wt.getMode() + \"\\t\" + forge.game.GuardProbe.params(wt.getParams()) + \"\\tbatch=\" + waiting.size());\n            game.recordTriggerFired();"),
        ("    private boolean runWaitingTrigger(final TriggerWaiting wt) {",
         "    private boolean runWaitingTrigger(final TriggerWaiting wt) {\n        if (forge.game.GuardProbe.enabled(game)) forge.game.GuardProbe.log(game, \"event\", wt.getMode() + \"\\t\" + forge.game.GuardProbe.params(wt.getParams()));"),
        ("        final WrappedAbility wrapperAbility = new WrappedAbility(regtrig, sa, decider);",
         "        if (forge.game.GuardProbe.enabled(game)) forge.game.GuardProbe.log(game, \"trigger\", regtrig.getMode() + \"\\thost=\" + forge.game.GuardProbe.card(host) + \"\\tid=\" + regtrig.getId() + \"\\tmandatory=\" + isMandatory + \"\\tstatic=\" + regtrig.isStatic() + \"\\tapi=\" + sa.getApi() + \"\\t\" + forge.game.GuardProbe.params(runParams));\n        final WrappedAbility wrapperAbility = new WrappedAbility(regtrig, sa, decider);"),
    ])
    overlay(args.forge, args.out, "ability/effects/TokenEffectBase.java", [
        ("        Set<Card> originalTokens = Sets.newHashSet(tokenTable.columnKeySet());",
         "        Set<Card> originalTokens = Sets.newHashSet(tokenTable.columnKeySet());\n        forge.game.GuardProbe.tokens(game, \"token-before\", sa, tokenTable);"),
        ("        tokenTable.rowKeySet().removeAll(toRemove);",
         "        tokenTable.rowKeySet().removeAll(toRemove);\n        forge.game.GuardProbe.tokens(game, \"token-after\", sa, tokenTable);"),
    ])
    overlay(args.forge, args.out, "replacement/ReplacementHandler.java", [
        ("        ReplacementResult res = executeReplacement(runParams, chosenRE, decider);",
         "        if (event == ReplacementType.CreateToken && forge.game.GuardProbe.enabled(game)) forge.game.GuardProbe.log(game, \"replacement-start\", \"host=\" + forge.game.GuardProbe.card(chosenRE.getHostCard()) + \"\\t\" + forge.game.GuardProbe.params(runParams));\n        ReplacementResult res = executeReplacement(runParams, chosenRE, decider);\n        if (event == ReplacementType.CreateToken && forge.game.GuardProbe.enabled(game)) forge.game.GuardProbe.log(game, \"replacement-result\", \"host=\" + forge.game.GuardProbe.card(chosenRE.getHostCard()) + \"\\tresult=\" + res);"),
    ])

if __name__ == "__main__":
    main()
