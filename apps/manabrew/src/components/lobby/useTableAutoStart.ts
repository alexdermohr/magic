import { useEffect, useRef } from "react";
import {
  tableController,
  tableIsReady,
  tableStartsAutomatically,
} from "@/components/lobby/tables.utils";
import { isExactBotBracket, type ExactBotBracket } from "@/components/lobby/randomBotDecks";
import type { RoomInfo } from "@/types/server";

interface TableAutoStartParams {
  room: RoomInfo | null;
  username: string | null;
  canAct: boolean;
  canFillBots: boolean;
  fillBots(bracket: ExactBotBracket): Promise<void> | void;
  start(): Promise<void>;
}

export function useTableAutoStart({
  room, username, canAct, canFillBots, fillBots, start,
}: TableAutoStartParams) {
  const filledRoom = useRef<string | null>(null);
  const startedRoom = useRef<string | null>(null);

  useEffect(() => {
    if (!room || room.status !== "Lobby") {
      startedRoom.current = null;
      filledRoom.current = null;
      return;
    }
    if (!tableStartsAutomatically(room) || (room.hosted && room.matchmade_bracket)) {
      startedRoom.current = null;
      return;
    }
    if (tableController(room) !== username || !canAct) return;
    if (tableIsReady(room) && startedRoom.current !== room.room_id) {
      startedRoom.current = room.room_id;
      void start();
      return;
    }
    // A native hosted table owns its own bot lifecycle. Browser-owned
    // matchmaking uses the same strict, distinct deck selection as manual fill.
    const bracket = room.matchmade_bracket;
    const key = room.room_id + ":" + bracket;
    if (
      !room.hosted &&
      room.format === "Commander" &&
      room.matchmade_bot_fill &&
      isExactBotBracket(bracket) &&
      room.players.length < room.max_players &&
      canFillBots &&
      filledRoom.current !== key
    ) {
      filledRoom.current = key;
      void fillBots(bracket);
    }
  }, [room, username, canAct, canFillBots, fillBots, start]);
}
