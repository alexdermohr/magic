package forge.harness.common;

import forge.game.GameEntity;
import forge.game.card.Card;
import forge.game.card.CardCollection;
import forge.game.combat.Combat;
import forge.game.combat.CombatUtil;
import forge.game.player.Player;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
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

    /** The defenders' creatures which may block the attacker as the board is now, before any attack. */
    public static List<Card> possibleBlockers(final Card attacker, final List<GameEntity> defenders) {
        final Set<Player> defendingPlayers = new LinkedHashSet<>();
        for (final GameEntity defender : defenders) {
            defendingPlayers.add(defendingPlayer(defender));
        }
        final List<Card> out = new ArrayList<>();
        for (final Player player : defendingPlayers) {
            for (final Card blocker : player.getCreaturesInPlay()) {
                if (CombatUtil.canBlock(attacker, blocker)) {
                    out.add(blocker);
                }
            }
        }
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
