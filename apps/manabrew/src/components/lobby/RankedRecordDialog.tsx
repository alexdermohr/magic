import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { stripUsernameTag } from "@/lib/username";
import { cn } from "@/lib/utils";
import { getPlatform } from "@/platform";
import type { RankedRecord } from "@/protocol";
import type { RankedRecordPayload } from "@/types/server";
import {
  gameResult,
  headToHeadStats,
  MIN_RANKED_GAMES,
  rankedStats,
  sortRankedPlayers,
} from "./ranked.utils";

interface RankedRecordDialogProps {
  onClose: () => void;
}

export function RankedRecordDialog({ onClose }: RankedRecordDialogProps) {
  const [record, setRecord] = useState<RankedRecord | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const { events, server } = getPlatform();
    const unsubscribe = events.on<RankedRecordPayload>("server:ranked_record", (payload) =>
      setRecord(payload.record),
    );
    server?.requestRankedRecord().catch(() => setFailed(true));
    return unsubscribe;
  }, []);
  const you = record?.you;
  const percent = new Intl.NumberFormat(undefined, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle className="flex items-center gap-2">
          <Trophy className="h-4 w-4" />
          Ranked leaderboard
        </DialogTitle>
        <DialogDescription>
          Win rate in rated games. Bots are not rated. Players with fewer than{" "}
          {MIN_RANKED_GAMES} rated games are provisional. Direct win rate counts games won by
          either you or that player.
        </DialogDescription>
        {!record && (
          <p className="py-6 text-center text-ui-meta italic text-muted-foreground">
            {failed ? "Couldn't load the record" : "Loading\u2026"}
          </p>
        )}
        {record && record.games.length === 0 && (
          <p className="py-6 text-center text-ui-meta italic text-muted-foreground">
            No ranked game has ended yet
          </p>
        )}
        {record && record.games.length > 0 && (
          <div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead className="text-right">Rated</TableHead>
                  <TableHead className="text-right">Won</TableHead>
                  <TableHead className="text-right">Lost</TableHead>
                  <TableHead className="text-right">Win rate</TableHead>
                  {you && <TableHead className="text-right">You vs them</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortRankedPlayers(record.players).map((player) => {
                  const stats = rankedStats(player);
                  const direct = headToHeadStats(player);
                  return (
                    <TableRow key={player.id} className={cn(player.id === you && "bg-muted/40")}>
                      <TableCell className="font-medium">
                        {stripUsernameTag(player.username)}
                        {player.id === you && " (you)"}
                        {stats.provisional && (
                          <div className="text-ui-meta font-normal text-muted-foreground">Provisional</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{stats.games}</TableCell>
                      <TableCell className="text-right tabular-nums">{player.wins}</TableCell>
                      <TableCell className="text-right tabular-nums">{player.losses}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {stats.winRate === null ? "—" : percent.format(stats.winRate)}
                      </TableCell>
                      {you && (
                        <TableCell className="text-right tabular-nums">
                          {player.id !== you &&
                            (direct.winRate === null ? (
                              "—"
                            ) : (
                              <>
                                <div>{player.your_wins}:{player.your_losses}</div>
                                <div className="text-ui-meta text-muted-foreground">
                                  {percent.format(direct.winRate)}
                                </div>
                              </>
                            ))}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <h3 className="px-2 pt-4 pb-1 text-ui-meta font-semibold uppercase tracking-wide text-muted-foreground">
              Latest games
            </h3>
            <ul className="divide-y">
              {record.games.map((game) => (
                <li key={game.game_id} className="space-y-0.5 px-2 py-2">
                  <p className="flex flex-wrap justify-between gap-x-3 text-ui-label font-medium">
                    {gameResult(game)}
                    <span className="text-ui-meta font-normal text-muted-foreground">
                      {new Date(game.started_at * 1000).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                      {game.turns !== undefined && `, ${game.turns} turns`}
                    </span>
                  </p>
                  <p className="text-ui-meta text-muted-foreground">
                    {game.seats
                      .map(
                        (seat) =>
                          `${stripUsernameTag(seat.username)}${seat.player ? "" : " (bot)"}: ${seat.deck_name}`,
                      )
                      .join(" \u00b7 ")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
