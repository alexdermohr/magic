import type { LucideIcon } from "lucide-react";
import {
  ArrowRightLeft,
  CircleCheck,
  CircleDot,
  Flag,
  Hand,
  Heart,
  Mountain,
  Settings2,
  Sparkles,
  Swords,
  Trash2,
  Zap,
} from "lucide-react";
import type {
  ChronicleCardDto,
  ChronicleEntryDto,
  ChronicleKind,
  ChronicleTurnDto,
  StepKind,
} from "@/protocol/game";

export const CHRONICLE_ICONS: Record<ChronicleKind, LucideIcon> = {
  mulligan: Hand,
  land: Mountain,
  cast: Sparkles,
  activate: Settings2,
  trigger: Zap,
  resolve: CircleCheck,
  combat: Swords,
  damage: Swords,
  life: Heart,
  zoneChange: ArrowRightLeft,
  discard: Trash2,
  result: Flag,
  other: CircleDot,
};

export function chronicleLength(chronicle: ChronicleTurnDto[]): number {
  return Number(chronicle.at(-1)?.entries.at(-1)?.id ?? 0);
}

/** The host writes relay usernames into the log. A bot's outlives the deck it was named after. */
export function namedChronicle(
  chronicle: ChronicleTurnDto[],
  players: readonly { id: string; name: string }[],
  shown: ReadonlyMap<string, string>,
): ChronicleTurnDto[] {
  const renamed = players.flatMap(({ id, name }) => {
    const display = shown.get(id);
    return name.includes("@") && display && display !== name ? [[name, display] as const] : [];
  });
  if (!renamed.length) return chronicle;
  const rename = (text: string) =>
    renamed.reduce((line, [name, display]) => line.replaceAll(name, () => display), text);
  return chronicle.map((turn) => ({
    ...turn,
    entries: turn.entries.map((entry) => ({ ...entry, text: rename(entry.text) })),
  }));
}

export interface ChronicleLine {
  entry: ChronicleEntryDto;
  count: number;
}

export interface ChronicleStep {
  step: StepKind | undefined;
  lines: ChronicleLine[];
}

export function chronicleSteps(entries: ChronicleEntryDto[]): ChronicleStep[] {
  const steps: ChronicleStep[] = [];
  for (const entry of entries) {
    let group = steps.at(-1);
    if (!group || group.step !== entry.step) {
      group = { step: entry.step, lines: [] };
      steps.push(group);
    }
    const last = group.lines.at(-1);
    if (last && last.entry.kind === entry.kind && last.entry.text === entry.text) last.count += 1;
    else group.lines.push({ entry, count: 1 });
  }
  return steps;
}

export type ChroniclePart = { text: string; card?: ChronicleCardDto };

/** Splits the text at its card names. Same-named cards are taken in their listed order. */
export function chronicleParts({ text, cards = [] }: ChronicleEntryDto): ChroniclePart[] {
  const parts: ChroniclePart[] = [];
  const open = [...cards].filter((card) => card.identity.name);
  let rest = text;
  while (rest) {
    let at = -1;
    let hit: ChronicleCardDto | undefined;
    for (const card of open) {
      const index = rest.indexOf(card.identity.name);
      if (index < 0) continue;
      const longer = hit && index === at && card.identity.name.length > hit.identity.name.length;
      if (!hit || index < at || longer) {
        at = index;
        hit = card;
      }
    }
    if (!hit) break;
    const { name } = hit.identity;
    if (at > 0) parts.push({ text: rest.slice(0, at) });
    parts.push({ text: name, card: hit });
    rest = rest.slice(at + name.length);
    const sameName = open.filter((card) => card.identity.name === name);
    if (sameName.length > 1) open.splice(open.indexOf(hit), 1);
  }
  if (rest) parts.push({ text: rest });
  return parts;
}
