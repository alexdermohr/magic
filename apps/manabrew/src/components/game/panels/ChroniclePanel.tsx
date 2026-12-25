import { memo, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChronicleCardDto, ChronicleTurnDto } from "@/protocol/game";
import { stepLabel } from "../game.utils";
import { ChronicleRow } from "./ChronicleRow";
import { chronicleLength, chronicleSteps } from "./chroniclePanel.utils";

const FOLLOW_EDGE_PX = 32;

interface ChroniclePanelProps {
  chronicle: ChronicleTurnDto[];
  onInspectCard: (card: ChronicleCardDto, anchor: HTMLElement) => void;
  resolvePlayerName: (playerId: string) => string;
  resolvePlayerColor: (playerId: string) => string;
}

export function ChroniclePanel({ chronicle, ...rowProps }: ChroniclePanelProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const length = chronicleLength(chronicle);
  const [readTo, setReadTo] = useState<number | null>(null);
  const unread = readTo === null ? 0 : Math.max(0, length - readTo);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [length]);

  const follow = () => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  };

  if (length === 0) {
    return <p className="px-1 text-ui-meta italic text-muted-foreground">Nothing happened yet.</p>;
  }
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        role="log"
        aria-live="off"
        aria-label="Game log"
        tabIndex={0}
        className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 [overflow-anchor:none]"
        onScroll={({ currentTarget: element }) => {
          const atEnd =
            element.scrollHeight - element.scrollTop - element.clientHeight < FOLLOW_EDGE_PX;
          if (atEnd === following.current) return;
          following.current = atEnd;
          setReadTo(atEnd ? null : length);
        }}
      >
        {chronicle.map((turn) => (
          <ChronicleTurn key={turn.id} turn={turn} {...rowProps} />
        ))}
      </div>
      {readTo !== null && (
        <Button
          variant="outline"
          size="sm"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 touch:min-h-11 shadow-lg"
          onClick={follow}
        >
          <ArrowDown className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          {unread > 0 ? `${unread} new` : `Latest`}
        </Button>
      )}
    </div>
  );
}

type ChronicleTurnProps = Omit<ChroniclePanelProps, "chronicle"> & { turn: ChronicleTurnDto };

const ChronicleTurn = memo(
  function ChronicleTurn({
    turn,
    onInspectCard,
    resolvePlayerName,
    resolvePlayerColor,
  }: ChronicleTurnProps) {
    return (
      <section className="pb-2">
        <header className="sticky top-0 z-10 flex items-center gap-2 bg-card py-1.5 text-ui-meta">
          <span className="font-game font-semibold tabular-nums lining-nums text-foreground">
            {turn.turn === 0 ? `Before the first turn` : `Turn ${turn.turn}`}
          </span>
          {turn.turn > 0 && turn.activePlayerId && (
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: resolvePlayerColor(turn.activePlayerId) }}
              />
              <span className="truncate">{resolvePlayerName(turn.activePlayerId)}</span>
            </span>
          )}
          <span className="h-px flex-1 bg-border/60" />
        </header>
        {chronicleSteps(turn.entries).map(({ step, lines }) => (
          <div key={lines[0]!.entry.id}>
            {turn.turn > 0 && step && (
              <div className="px-1.5 pt-1 text-ui-caption text-muted-foreground">
                {stepLabel(step)}
              </div>
            )}
            <ol>
              {lines.map((line) => (
                <ChronicleRow
                  key={line.entry.id}
                  line={line}
                  playerColor={line.entry.playerId && resolvePlayerColor(line.entry.playerId)}
                  onInspectCard={onInspectCard}
                />
              ))}
            </ol>
          </div>
        ))}
      </section>
    );
  },
  ({ turn: before }, { turn: after }) =>
    before === after ||
    (before.entries.length === after.entries.length &&
      before.entries.every((entry, index) => entry.text === after.entries[index]!.text)),
);
