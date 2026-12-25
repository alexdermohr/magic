import { createElement } from "react";
import type { ChronicleCardDto } from "@/protocol/game";
import { DynamicTextRender } from "@/components/game/DynamicTextRender";
import { CHRONICLE_ICONS, chronicleParts, type ChronicleLine } from "./chroniclePanel.utils";

interface ChronicleRowProps {
  line: ChronicleLine;
  playerColor: string | undefined;
  onInspectCard: (card: ChronicleCardDto, anchor: HTMLElement) => void;
}

export function ChronicleRow({ line, playerColor, onInspectCard }: ChronicleRowProps) {
  const { entry, count } = line;
  return (
    <li className="flex items-start gap-2 rounded-md px-1.5 py-1 text-ui-meta text-foreground">
      <span
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-l-2 border-transparent text-muted-foreground"
        style={playerColor ? { borderColor: playerColor } : undefined}
      >
        {createElement(CHRONICLE_ICONS[entry.kind], {
          className: "h-3.5 w-3.5",
          "aria-hidden": true,
        })}
      </span>
      <span className="min-w-0 flex-1 whitespace-pre-line break-words leading-snug">
        {chronicleParts(entry).map((part, index) =>
          part.card ? (
            <button
              key={index}
              type="button"
              className="inline rounded font-semibold text-primary underline decoration-dotted underline-offset-2 touch:py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={(event) => onInspectCard(part.card!, event.currentTarget)}
            >
              {part.text}
            </button>
          ) : (
            <DynamicTextRender key={index} text={part.text} />
          ),
        )}
        {count > 1 && (
          <span className="ml-1.5 rounded-full bg-muted px-1.5 font-semibold tabular-nums lining-nums">
            {`×${count}`}
          </span>
        )}
      </span>
    </li>
  );
}
