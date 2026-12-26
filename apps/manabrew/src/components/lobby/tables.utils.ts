import type { PlayerInfo, RoomInfo, RoomPlayerInfo } from "@/types/server";

export function seatedPlayers(room: RoomInfo): RoomPlayerInfo[] {
  return [
    ...room.players,
    ...(room.external_seats ?? []).map((seat) => ({
      username: seat.name,
      seat_index: seat.seat_index,
      ready: true,
      connected: true,
      external: true,
    })),
  ];
}

export function needsFormatChoice(room: RoomInfo) {
  return (
    room.format === "Any" &&
    !room.draft_config &&
    !room.sealed_config &&
    room.players.every((player) => player.is_bot)
  );
}

/** The relay's rule: the longest-seated connected human runs the table. */
export function seatedController(players: readonly RoomInfo["players"][number][]) {
  const humans = players.filter((player) => !player.is_bot);
  return humans.find((player) => player.connected) ?? humans[0] ?? players[0];
}

export function tableController(room: RoomInfo): string | undefined {
  return seatedController(room.players)?.username;
}

export function tableStartsAutomatically(room: RoomInfo): boolean {
  return (
    !room.draft_config &&
    !room.sealed_config &&
    !["Any", "Draft", "Sealed"].includes(room.format) &&
    !!room.matchmade_bracket &&
    room.auto_start !== false
  );
}

export function tableIsReady(room: RoomInfo): boolean {
  return (
    room.players.length === room.max_players &&
    room.players.length >= 2 &&
    room.players.every((player) => player.connected && player.ready && !!player.selected_deck_name)
  );
}

export function canResumeHostedGame(
  room: RoomInfo | null,
  playerId: string | null,
  players: readonly PlayerInfo[],
  username: string | null,
  connected: boolean,
  leavingRoomId: string | null,
): boolean {
  return (
    connected &&
    !!playerId &&
    !!username &&
    !!room &&
    !leavingRoomId &&
    room.hosted &&
    room.engine === "Forge" &&
    room.status === "InGame" &&
    !room.draft_config &&
    !room.sealed_config &&
    players.some(
      (player) =>
        player.player_id === playerId &&
        player.username === username &&
        player.connected &&
        player.room_id === room.room_id,
    ) &&
    room.players.some(
      (player) => player.username === username && player.connected && !player.is_bot,
    )
  );
}
