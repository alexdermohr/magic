import { useEffect, useMemo, useState } from "react";
import { ANALYSIS_CONCURRENCY, cachedDeckBracket, deckBracket } from "@/lib/queueDecks";
import { deckAnalysisSignature } from "@/stores/useDeckAnalysisStore";
import type { Deck } from "@/protocol/deck";

type CheckedBracket = { signature: string; bracket: number };

/** Brackets by deck id, bound to the exact analyzed card list rather than the
 *  stable saved-deck ID. An edited deck never inherits its previous rating. */
export function useDeckBrackets(
  decks: { id: string; deck: Deck }[],
  enabled: boolean,
): Record<string, number> {
  const [checked, setChecked] = useState<Record<string, CheckedBracket>>({});
  const revisions = decks.map(({ id, deck }) => ({
    id,
    deck,
    signature: deckAnalysisSignature(deck),
  }));
  const key = JSON.stringify(revisions.map(({ id, signature }) => [id, signature]));

  const cached = useMemo(() => {
    const result: Record<string, number> = {};
    for (const { id, deck } of revisions) {
      const bracket = cachedDeckBracket(deck);
      if (bracket !== undefined) result[id] = bracket;
    }
    return result;
    // The key includes every card-list revision relevant to assessment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    // Drop removed or superseded entries instead of retaining old revisions.
    setChecked((current) =>
      Object.fromEntries(
        revisions.flatMap(({ id, signature }) =>
          current[id]?.signature === signature ? [[id, current[id]]] : [],
        ),
      ),
    );
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      for (let i = 0; i < revisions.length && !cancelled; i += ANALYSIS_CONCURRENCY) {
        await Promise.all(
          revisions.slice(i, i + ANALYSIS_CONCURRENCY).map(async ({ id, deck, signature }) => {
            try {
              const bracket = await deckBracket(deck);
              if (!cancelled)
                setChecked((current) => ({ ...current, [id]: { signature, bracket } }));
            } catch (error) {
              console.warn("[matchmaking] bracket analysis failed", error);
            }
          }),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  return useMemo(() => {
    const result = { ...cached };
    for (const { id, signature } of revisions) {
      if (checked[id]?.signature === signature) result[id] = checked[id].bracket;
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cached, checked, key]);
}
