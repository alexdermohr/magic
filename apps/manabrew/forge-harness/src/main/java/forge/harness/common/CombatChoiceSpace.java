package forge.harness.common;

import forge.game.GameEntity;
import forge.game.card.Card;
import forge.game.card.CardCollection;
import forge.game.combat.Combat;
import forge.game.combat.CombatUtil;
import forge.game.player.Player;
import forge.game.staticability.StaticAbilityCantAttackBlock;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class CombatChoiceSpace {
    private CombatChoiceSpace() {}

    public static List<Card> legalAttackers(final Player attacker, final Combat combat) {
        final List<Card> out = new ArrayList<>();
        final CardCollection creatures = attacker.getCreaturesInPlay();
        for (final Card c : creatures) {
            for (final GameEntity defender : combat.getDefenders()) {
                if (CombatUtil.canAttack(c, defender)) {
                    out.add(c);
                    break;
                }
            }
        }
        return out;
    }

    public static List<GameEntity> legalDefendersForAttacker(final Card attacker, final Combat combat) {
        final List<GameEntity> out = new ArrayList<>();
        for (final GameEntity defender : combat.getDefenders()) {
            if (CombatUtil.canAttack(attacker, defender)) {
                out.add(defender);
            }
        }
        return out;
    }

    /**
     * For each attacker, the creatures of its defenders which may block it as the board is now, before any
     * attack. A player with fewer of them than the attacker's minimum, as with menace, cannot block it.
     * The checks of CombatUtil.canBlock(attacker, blocker), with those of the blocker alone made once.
     */
    public static Map<Card, List<Card>> possibleBlockers(final Map<Card, List<GameEntity>> defendersByAttacker) {
        final Map<Player, List<Card>> ableByPlayer = new HashMap<>();
        final Map<Card, List<Card>> out = new LinkedHashMap<>();
        defendersByAttacker.forEach((attacker, defenders) -> {
            final Set<Player> players = new LinkedHashSet<>();
            defenders.forEach(defender -> players.add(defendingPlayer(defender)));
            final List<Card> possible = new ArrayList<>();
            for (final Player player : players) {
                final List<Card> blockers = new ArrayList<>(ableByPlayer.computeIfAbsent(player,
                        key -> key.getCreaturesInPlay().stream().filter(CombatUtil::canBlock).toList()));
                blockers.removeIf(blocker -> StaticAbilityCantAttackBlock.cantBlockBy(attacker, blocker));
                if (!blockers.isEmpty()
                        && blockers.size() >= CombatUtil.getMinNumBlockersForAttacker(attacker, player)) {
                    possible.addAll(blockers);
                }
            }
            out.put(attacker, possible);
        });
        return out;
    }

    private static Player defendingPlayer(final GameEntity defender) {
        if (defender instanceof Player) {
            return (Player) defender;
        }
        final Card card = (Card) defender;
        return card.isBattle() ? card.getProtectingPlayer() : card.getController();
    }

    public static List<Card> legalBlockers(final Player defender, final Combat combat) {
        final List<Card> out = new ArrayList<>();
        for (final Card blocker : defender.getCreaturesInPlay()) {
            for (final Card attacker : combat.getAttackers()) {
                if (CombatUtil.canBlock(attacker, blocker, combat)) {
                    out.add(blocker);
                    break;
                }
            }
        }
        return out;
    }

    public static List<Card> legalAttackersForBlocker(
            final Card blocker,
            final List<Card> attackers,
            final Combat combat) {
        final List<Card> out = new ArrayList<>();
        for (final Card attacker : attackers) {
            if (CombatUtil.canBlock(attacker, blocker, combat)) {
                out.add(attacker);
            }
        }
        return out;
    }

    public static boolean canBlock(final Card attacker, final Card blocker, final Combat combat) {
        return CombatUtil.canBlock(attacker, blocker, combat);
    }
}
