use std::sync::Arc;
use std::time::{Duration, Instant};

use tracing::{info, warn};

use crate::analytics::{self, GameEndReason};
use crate::connection::{broadcast_room_transport, broadcast_to_room, emit_to};
use crate::lobby;
use crate::protocol::{RoomStatus, ServerMessage};
use crate::room::Room;
use crate::state::ServerState;

const CLEANUP_INTERVAL: Duration = Duration::from_secs(60);
const STALE_CONNECTED_TIMEOUT: Duration = Duration::from_secs(180);
const IN_GAME_DISCONNECTED_GRACE: Duration = Duration::from_secs(3600);
const LOBBY_DISCONNECTED_GRACE: Duration = Duration::from_secs(300);
pub(crate) const RECONNECT_ABORT_MARGIN: Duration = Duration::from_secs(5);

pub async fn cleanup_loop(state: Arc<ServerState>) {
    let mut ticker = tokio::time::interval(CLEANUP_INTERVAL);
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

    loop {
        ticker.tick().await;
        cleanup_stale_state(&state);
    }
}

fn cleanup_stale_state(state: &Arc<ServerState>) {
    let now = Instant::now();
    let stale_players = state
        .players
        .iter()
        .filter_map(|entry| {
            let player = entry.value();
            (player.connected && now.duration_since(player.last_seen) >= STALE_CONNECTED_TIMEOUT)
                .then(|| {
                    (
                        entry.key().clone(),
                        player.username.clone(),
                        player.generation,
                    )
                })
        })
        .collect::<Vec<_>>();

    for (player_id, username, generation) in stale_players {
        warn!(
            "[cleanup] '{}' had no websocket frames for {}s -- marking disconnected",
            username,
            STALE_CONNECTED_TIMEOUT.as_secs()
        );
        mark_disconnected(state, &player_id, generation);
    }

    let mut humanless_rooms = Vec::new();
    for mut entry in state.rooms.iter_mut() {
        let room = entry.value_mut();
        crate::recovery::refresh_connected(state, room);
        if !matches!(room.status, RoomStatus::InGame | RoomStatus::Finished)
            || room.has_connected_human()
        {
            room.humanless_since = None;
            continue;
        }
        let since = *room.humanless_since.get_or_insert(now);
        if now.duration_since(since) >= seat_grace(room) {
            humanless_rooms.push(entry.key().clone());
        }
    }
    for room_id in humanless_rooms {
        abort_humanless_room(state, &room_id);
    }

    let rooms_to_remove = state
        .rooms
        .iter()
        .filter_map(|entry| room_is_stale(state, entry.value(), now).then(|| entry.key().clone()))
        .collect::<Vec<_>>();

    for room_id in rooms_to_remove {
        info!(
            "[cleanup] removing stale room {}",
            &room_id[..8.min(room_id.len())]
        );
        remove_room_and_clear_sessions(state, &room_id, GameEndReason::StaleExpired);
    }
}

/// A finished table is held like a lobby. A longer retention protects running games only.
fn seat_grace(room: &Room) -> Duration {
    let grace = Duration::from_secs(room.reconnect_timeout_s as u64) + RECONNECT_ABORT_MARGIN;
    match room.status {
        RoomStatus::Finished => grace.min(LOBBY_DISCONNECTED_GRACE),
        _ => grace,
    }
}

fn room_is_stale(state: &Arc<ServerState>, room: &Room, now: Instant) -> bool {
    if room.parent_limited_room.is_some() {
        return !paired_room_has_participants(state, room, now);
    }
    match room.status {
        RoomStatus::Lobby => room.all_disconnected(),
        RoomStatus::InGame => in_game_room_expired(state, room, now),
        RoomStatus::Finished => in_game_room_expired(state, room, now),
    }
}

pub(crate) fn paired_room_has_participants(
    state: &Arc<ServerState>,
    room: &Room,
    now: Instant,
) -> bool {
    let grace = Duration::from_secs(room.reconnect_timeout_s as u64) + RECONNECT_ABORT_MARGIN;
    room.players
        .iter()
        .filter(|seat| !seat.is_bot)
        .map(|seat| seat.player_id.as_str())
        .chain(
            room.observers
                .iter()
                .map(|observer| observer.player_id.as_str()),
        )
        .any(|player_id| {
            state.players.get(player_id).is_some_and(|player| {
                player.room_id.as_deref() == Some(room.room_id.as_str())
                    && (player.connected
                        || player
                            .disconnected_at
                            .is_some_and(|since| now.duration_since(since) < grace))
            })
        })
}

fn abort_humanless_room(state: &Arc<ServerState>, room_id: &str) {
    let Some((info, notify)) = lobby::reset_room_to_lobby_if(
        state, room_id, GameEndReason::Abandoned, |room| {
            matches!(room.status, RoomStatus::InGame | RoomStatus::Finished)
                && !room.has_connected_human()
                && !room.players.iter().filter(|seat| !seat.is_bot).any(|seat|
                    state.players.get(&seat.player_id).is_some_and(|p| p.connected))
                && room.humanless_since.is_some_and(|since| since.elapsed() >= seat_grace(room))
        })
    else {
        return;
    };
    info!(
        "[cleanup] room {} had no connected human players -- reset to lobby",
        &room_id[..8.min(room_id.len())]
    );
    broadcast_to_room(state, room_id, &ServerMessage::RoomUpdate { room: info });
    let aborted = ServerMessage::GameAborted {
        room_id: room_id.to_string(),
    };
    if let Ok(json) = serde_json::to_string(&aborted) {
        for pid in &notify {
            emit_to(state, pid, &aborted, &json);
        }
    }
}

pub fn schedule_host_resume_abort(
    state: Arc<ServerState>,
    room_id: String,
    host_player_id: String,
) {
    let Some(grace) = state.rooms.get(&room_id).map(|room| seat_grace(&room)) else {
        return;
    };
    let disconnected_at = state
        .players
        .get(&host_player_id)
        .and_then(|p| p.disconnected_at);

    let remaining = grace
        .saturating_sub(disconnected_at.map_or(Duration::ZERO, |at| at.elapsed()));
    tokio::spawn(async move {
        tokio::time::sleep(remaining).await;

        // Share the same session gate as authentication, so a reclaim cannot
        // race the final disconnected check and durable invalidation.
        let username = state.players.get(&host_player_id).map(|p| p.username.clone());
        let _session_guard = username.as_deref().map(|name| state.lock_session(name));
        // ResumeRoom rotates host_player_id and session reclaim flips the
        // player back to connected; either one disarms this abort.
        let host_still_gone = state
            .rooms
            .get(&room_id)
            .map(|room| {
                matches!(room.status, RoomStatus::InGame | RoomStatus::Finished)
                    && room.host_player_id == host_player_id
            })
            .unwrap_or(false)
            && state
                .players
                .get(&host_player_id)
                .map(|player| !player.connected && player.disconnected_at == disconnected_at)
                .unwrap_or(true);
        if !host_still_gone {
            return;
        }

        if let Some(mut room) = state.rooms.get_mut(&room_id) {
            if crate::recovery::invalidate(&state, &mut room).is_err() { return; }
        } else { return; }
        info!(
            "[cleanup] hosted in-game room {} host never resumed -- removing",
            &room_id[..8.min(room_id.len())]
        );
        broadcast_to_room(
            &state,
            &room_id,
            &ServerMessage::GameAborted {
                room_id: room_id.clone(),
            },
        );
        remove_room_and_clear_sessions(&state, &room_id, GameEndReason::HostLost);
    });
}

pub fn schedule_peer_host_loss(state: Arc<ServerState>, room_id: String, player_id: String) {
    let Some(timeout_s) = state
        .rooms
        .get(&room_id)
        .filter(|room| room.parent_limited_room.is_some() || !room.is_limited_session())
        .map(|room| room.reconnect_timeout_s)
    else {
        return;
    };
    let timeout = Duration::from_secs(timeout_s as u64);
    let disconnected_at = state
        .players
        .get(&player_id)
        .and_then(|p| p.disconnected_at);

    tokio::spawn(async move {
        tokio::time::sleep(timeout + RECONNECT_ABORT_MARGIN).await;

        let still_hosting = state
            .rooms
            .get(&room_id)
            .map(|room| room.status == RoomStatus::InGame && room.host_player_id == player_id)
            .unwrap_or(false);
        let still_gone = state
            .players
            .get(&player_id)
            .map(|player| !player.connected && player.disconnected_at == disconnected_at)
            .unwrap_or(true);
        if !still_hosting || !still_gone {
            return;
        }

        let Some((info, notify)) =
            lobby::reset_room_to_lobby(&state, &room_id, GameEndReason::HostLost)
        else {
            return;
        };
        info!(
            "[cleanup] room {} lost the seat holding its engine -- game ended, room reset to lobby",
            &room_id[..8.min(room_id.len())]
        );
        broadcast_to_room(&state, &room_id, &ServerMessage::RoomUpdate { room: info });
        let aborted = ServerMessage::GameAborted {
            room_id: room_id.clone(),
        };
        if let Ok(json) = serde_json::to_string(&aborted) {
            for pid in &notify {
                emit_to(&state, pid, &aborted, &json);
            }
        }
    });
}

/// Human seats lost while the game ran keep a full lobby grace from FinishGame.
/// The timer armed during the game still runs; it must not expire this hold.
/// A bot is not a seat that returns, and removing one cancels the rematch.
pub fn release_absent_seats(state: &Arc<ServerState>, room_id: &str) {
    let absent: Vec<String> = state.rooms.get(room_id).map_or_else(Vec::new, |room| {
        room.players
            .iter()
            .filter(|seat| !seat.is_bot && !seat.connected)
            .map(|seat| seat.player_id.clone())
            .collect()
    });
    for player_id in absent {
        let disconnected_at = state.players.get(&player_id).and_then(|p| p.disconnected_at);
        // A fresh five minutes. The absence before FinishGame does not count,
        // and this timer is not itself extended again.
        arm_seat_forfeit(
            state.clone(),
            room_id.to_string(),
            player_id,
            LOBBY_DISCONNECTED_GRACE,
            false,
            disconnected_at,
        );
    }
}

fn seat_forfeit_policy(room: &Room) -> Option<(Duration, bool)> {
    (room.parent_limited_room.is_some() || !room.is_limited_session())
        .then(|| (seat_grace(room), room.status == RoomStatus::InGame))
}

pub fn schedule_seat_forfeit(state: Arc<ServerState>, room_id: String, player_id: String) {
    let policy = state
        .rooms
        .get(&room_id)
        .and_then(|room| seat_forfeit_policy(&room));
    schedule_with_policy(state, room_id, player_id, policy);
}

fn schedule_with_policy(
    state: Arc<ServerState>,
    room_id: String,
    player_id: String,
    policy: Option<(Duration, bool)>,
) {
    let Some((grace, cover_finish_hold)) = policy else {
        return;
    };
    let disconnected_at = state.players.get(&player_id).and_then(|p| p.disconnected_at);
    let elapsed = disconnected_at.map_or(Duration::ZERO, |at| at.elapsed());
    arm_seat_forfeit(
        state,
        room_id,
        player_id,
        grace.saturating_sub(elapsed),
        cover_finish_hold,
        disconnected_at,
    );
}

#[cfg(test)]
thread_local! {
    static FINISH_BEFORE_ARM: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    static FINISH_BEFORE_LOCK: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

fn arm_seat_forfeit(
    state: Arc<ServerState>,
    room_id: String,
    player_id: String,
    remaining: Duration,
    cover_finish_hold: bool,
    disconnected_at: Option<Instant>,
) {
    tokio::spawn(async move {
        let mut delay = remaining;
        loop {
            tokio::time::sleep(delay).await;
            #[cfg(test)]
            if FINISH_BEFORE_LOCK.replace(false) {
                let mut room = state.rooms.get_mut(&room_id).unwrap();
                room.status = RoomStatus::Finished;
                room.finished_at = Some(tokio::time::Instant::now());
            }
            let Some(extra) = forfeit_seat(&state, &room_id, &player_id, disconnected_at, cover_finish_hold) else {
                return;
            };
            delay = extra;
        }
    });
}

fn forfeit_seat(
    state: &Arc<ServerState>,
    room_id: &str,
    player_id: &str,
    disconnected_at: Option<Instant>,
    cover_finish_hold: bool,
) -> Option<Duration> {
    let username = state.players.get(player_id).map(|p| p.username.clone());
    let _session_guard = username.as_deref().map(|name| state.lock_session(name));
    let still_gone = state.players.get(player_id).map_or(disconnected_at.is_none(), |player| {
        !player.connected
            && player.room_id.as_deref() == Some(room_id)
            && player.disconnected_at == disconnected_at
    });
    if !still_gone {
        return None;
    }
    let (username, info, parent_id) = {
        let mut room = state.rooms.get_mut(room_id)?;
        if !matches!(room.status, RoomStatus::InGame | RoomStatus::Finished)
            && room.parent_limited_room.is_none()
        {
            return None;
        }
        let seat = room.players.iter().find(|slot| slot.player_id == player_id)?;
        if room.status == RoomStatus::Finished {
            if seat.is_bot {
                return None;
            }
            // FinishGame and removal must linearize under this same write lock.
            if cover_finish_hold {
                if let Some(started) = room.finished_at {
                    let left = LOBBY_DISCONNECTED_GRACE.saturating_sub(started.elapsed());
                    if !left.is_zero() {
                        return Some(left);
                    }
                }
            }
        }
        crate::recovery::invalidate(state, &mut room).ok()?;
        let slot = room.remove_player(player_id)?;
        (
            slot.username,
            room.to_room_info(),
            room.parent_limited_room.clone(),
        )
    };
    release_room_session(state, room_id, player_id, parent_id.as_deref());
    let abandoned = state.rooms.get(room_id).is_some_and(|room| {
        room.parent_limited_room.is_some()
            && !paired_room_has_participants(state, &room, Instant::now())
    });
    if abandoned {
        remove_room_and_clear_sessions(state, room_id, GameEndReason::Abandoned);
        return None;
    }
    info!(
        "[cleanup] '{}' did not reconnect within grace -- forfeiting seat in room {}",
        username,
        &room_id[..8.min(room_id.len())]
    );
    broadcast_to_room(
        state,
        room_id,
        &ServerMessage::PlayerLeft {
            room_id: room_id.to_string(),
            username,
        },
    );
    broadcast_to_room(state, room_id, &ServerMessage::RoomUpdate { room: info });
    None
}

fn disconnected_room_grace(reconnect_timeout_s: u32) -> Duration {
    IN_GAME_DISCONNECTED_GRACE
        .max(Duration::from_secs(reconnect_timeout_s as u64) + RECONNECT_ABORT_MARGIN)
}

fn in_game_room_expired(state: &Arc<ServerState>, room: &Room, now: Instant) -> bool {
    if !room.all_disconnected() {
        return false;
    }

    room.players
        .iter()
        .map(|slot| slot.player_id.as_str())
        .chain(
            room.observers
                .iter()
                .map(|observer| observer.player_id.as_str()),
        )
        .filter_map(|player_id| state.players.get(player_id).and_then(|p| p.disconnected_at))
        .max()
        .is_some_and(|latest| {
            now.duration_since(latest) >= disconnected_room_grace(room.reconnect_timeout_s)
        })
}

pub fn mark_disconnected(state: &Arc<ServerState>, player_id: &str, our_generation: u64) {
    // Drop the map guard before acquiring the session gate, just as the
    // receive/auth paths do. Otherwise old teardown can mark the replacement's
    // room disconnected after reclaim has already installed its new owner.
    let username = state.players.get(player_id).map(|p| p.username.clone());
    if let Some(username) = username {
        let _session_guard = state.lock_session(&username);
        mark_disconnected_inner(state, player_id, our_generation);
    }
    crate::connection::broadcast_player_list(state);
}

fn mark_disconnected_inner(state: &Arc<ServerState>, player_id: &str, our_generation: u64) {
    let (username, room_id) = {
        if let Some(mut player) = state.players.get_mut(player_id) {
            if player.generation != our_generation {
                info!(
                    "[disconnect] '{}' old connection cleaned up (session reclaimed by new connection)",
                    player.username
                );
                return;
            }
            if !player.connected { return; } // duplicate teardown must not reset the deadline
            player.connected = false;
            player.disconnected_at = Some(Instant::now());
            (player.username.clone(), player.room_id.clone())
        } else {
            return;
        }
    };
    if let Some(id) = &room_id {
        crate::recovery::note_disconnect(state, id, player_id);
    }
    let parent_id = room_id.as_ref().and_then(|id| {
        crate::draft_clock::pause_disconnected_host(state, id, player_id);
        state
            .rooms
            .get(id)
            .and_then(|room| room.parent_limited_room.clone())
    });
    if let Some(parent_id) = parent_id {
        let lost_host = state
            .rooms
            .get_mut(&parent_id)
            .map(|mut room| {
                room.set_connected(player_id, false);
                room.is_host(player_id)
            })
            .unwrap_or(false);
        let info = state.rooms.get(&parent_id).map(|room| room.to_room_info());
        if let Some(room) = info {
            broadcast_to_room(state, &parent_id, &ServerMessage::RoomUpdate { room });
        }
        if lost_host {
            schedule_peer_host_loss(state.clone(), parent_id, player_id.to_string());
        }
    }

    if let Some(rid) = &room_id {
        let room_status = state.rooms.get(rid).map(|r| r.status.clone());

        match room_status {
            Some(RoomStatus::InGame) => {
                let host_without_player = state
                    .rooms
                    .get(rid)
                    .map(|room| room.is_host(player_id) && !room.host_is_player())
                    .unwrap_or(false);
                if host_without_player {
                    // Give the host the same reconnect grace as a player: it can
                    // come back via session reclaim or ResumeRoom. Killing the
                    // room here would abort every guest's game on a host blip.
                    if let Some(mut room) = state.rooms.get_mut(rid) {
                        room.set_connected(player_id, false);
                    } else {
                        return;
                    }
                    info!(
                        "[disconnect] hosted in-game room {} lost its non-playing host -- awaiting resume",
                        &rid[..8]
                    );
                    broadcast_to_room(
                        state,
                        rid,
                        &ServerMessage::PlayerDisconnected {
                            username: username.clone(),
                        },
                    );
                    schedule_host_resume_abort(state.clone(), rid.clone(), player_id.to_string());
                    return;
                }

                let peer_host_lost = state
                    .rooms
                    .get(rid)
                    .map(|room| !room.hosted && room.is_host(player_id) && room.host_is_player())
                    .unwrap_or(false);

                let paired_limited = state
                    .rooms
                    .get(rid)
                    .is_some_and(|room| room.parent_limited_room.is_some());
                // FinishGame can take the lock as soon as the absence is visible.
                let (holds_seat, policy) = {
                    let Some(mut room) = state.rooms.get_mut(rid) else {
                        return;
                    };
                    room.set_connected(player_id, false);
                    let seated = room.players.iter().any(|slot| slot.player_id == player_id);
                    (seated, seat_forfeit_policy(&room))
                };
                let schedule = || {
                    schedule_with_policy(state.clone(), rid.clone(), player_id.to_string(), policy);
                };

                #[cfg(test)]
                if FINISH_BEFORE_ARM.replace(false) {
                    let mut room = state.rooms.get_mut(rid).unwrap();
                    assert!(room.players.iter().any(|s| s.player_id == player_id && !s.connected));
                    room.status = RoomStatus::Finished;
                    room.finished_at = Some(tokio::time::Instant::now());
                    drop(room);
                    release_absent_seats(state, rid);
                }

                // A replicated engine does not die with its host: another
                // seat takes over at once and the lost host becomes an
                // ordinary disconnected seat.
                let migrated = peer_host_lost
                    && state.rooms.get_mut(rid).is_some_and(|mut room| {
                        room.engine_survives_host_loss() && room.migrate_host()
                    });
                if migrated {
                    info!(
                        "[disconnect] in-game room {} lost its host -- another seat took over",
                        &rid[..8]
                    );
                    broadcast_to_room(
                        state,
                        rid,
                        &ServerMessage::PlayerDisconnected {
                            username: username.clone(),
                        },
                    );
                    if holds_seat {
                        schedule();
                    }
                    let info = state.rooms.get(rid).map(|room| room.to_room_info());
                    if let Some(room) = info {
                        broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room });
                    }
                    return;
                }

                if peer_host_lost {
                    info!(
                        "[disconnect] in-game room {} lost the seat holding its engine -- awaiting resume",
                        &rid[..8]
                    );
                    broadcast_to_room(
                        state,
                        rid,
                        &ServerMessage::PlayerDisconnected {
                            username: username.clone(),
                        },
                    );
                    schedule_peer_host_loss(state.clone(), rid.clone(), player_id.to_string());
                    if paired_limited {
                        schedule();
                    }
                    return;
                }

                info!(
                    "[disconnect] '{}' marked disconnected in in-game room {} (session preserved)",
                    username,
                    &rid[..8]
                );
                if holds_seat {
                    schedule();
                }
                broadcast_to_room(
                    state,
                    rid,
                    &ServerMessage::PlayerDisconnected {
                        username: username.clone(),
                    },
                );

                let info = state.rooms.get(rid).map(|room| room.to_room_info());
                if let Some(room) = info {
                    broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room });
                }
            }
            Some(RoomStatus::Finished) => {
                let (host, bot) = state
                    .rooms
                    .get_mut(rid)
                    .map(|mut room| {
                        room.set_connected(player_id, false);
                        let host = room.is_host(player_id);
                        let bot = room
                            .players
                            .iter()
                            .any(|slot| slot.player_id == player_id && slot.is_bot);
                        (host, bot)
                    })
                    .unwrap_or((false, false));
                broadcast_to_room(
                    state,
                    rid,
                    &ServerMessage::PlayerDisconnected {
                        username: username.clone(),
                    },
                );
                let room = state.rooms.get(rid).map(|room| room.to_room_info());
                if let Some(room) = room {
                    broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room });
                }
                if host {
                    schedule_host_resume_abort(state.clone(), rid.clone(), player_id.to_string());
                } else if !bot {
                    // A bot is not an absent human. Forfeiting it here cancels rematch.
                    schedule_seat_forfeit(state.clone(), rid.clone(), player_id.to_string());
                }
            }
            Some(RoomStatus::Lobby) => {
                let paired_limited = state
                    .rooms
                    .get(rid)
                    .is_some_and(|room| room.parent_limited_room.is_some());
                if paired_limited {
                    if let Some(mut room) = state.rooms.get_mut(rid) {
                        room.set_connected(player_id, false);
                    }
                    schedule_seat_forfeit(state.clone(), rid.clone(), player_id.to_string());
                    broadcast_to_room(
                        state,
                        rid,
                        &ServerMessage::PlayerDisconnected {
                            username: username.clone(),
                        },
                    );
                    let info = state.rooms.get(rid).map(|room| room.to_room_info());
                    if let Some(info) = info {
                        broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room: info });
                    }
                    return;
                }
                let held = state.rooms.get_mut(rid).is_some_and(|mut room| {
                    let held = room.matchmade_bracket.is_none()
                        && lobby::is_ordinary_hosted_forge(&room)
                        && room.players.iter().any(|seat| seat.player_id == player_id && !seat.is_bot);
                    if held {
                        room.set_connected(player_id, false);
                    }
                    held
                });
                if held {
                    info!(
                        "[disconnect] '{}' disconnected from lobby room {} (seat held)",
                        username,
                        &rid[..8]
                    );
                    broadcast_to_room(
                        state,
                        rid,
                        &ServerMessage::PlayerDisconnected {
                            username: username.clone(),
                        },
                    );
                    let info = state.rooms.get(rid).map(|room| room.to_room_info());
                    if let Some(room) = info {
                        broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room });
                    }
                    schedule_lobby_release(state.clone(), rid.clone(), player_id.to_string());
                    return;
                }
                leave_lobby(state, rid, player_id, &username);
            }
            None => {
                info!("[cleanup] '{}' removed (room no longer exists)", username);
                state.players.remove(player_id);
            }
        }
    } else {
        info!("[cleanup] '{}' removed (was not in a room)", username);
        state.players.remove(player_id);
    }
}

/// A tablet that switches apps loses its socket at once. The seat, deck and
/// readiness outlive that; a player who stays away frees the table.
fn schedule_lobby_release(state: Arc<ServerState>, room_id: String, player_id: String) {
    let disconnected_at = state.players.get(&player_id).and_then(|p| p.disconnected_at);
    tokio::spawn(async move {
        tokio::time::sleep(LOBBY_DISCONNECTED_GRACE).await;

        let Some(username) = state.players.get(&player_id).map(|p| p.username.clone()) else {
            return;
        };
        {
            let _session_guard = state.lock_session(&username);
            let still_gone = state.players.get(&player_id).is_some_and(|player| {
                !player.connected
                    && player.room_id.as_deref() == Some(room_id.as_str())
                    && player.disconnected_at == disconnected_at
            });
            if !still_gone {
                return;
            }
            let in_lobby = state
                .rooms
                .get(&room_id)
                .is_some_and(|room| room.status == RoomStatus::Lobby);
            if !in_lobby {
                return;
            }
            leave_lobby(&state, &room_id, &player_id, &username);
        }
        crate::connection::broadcast_player_list(&state);
    });
}

fn leave_lobby(state: &Arc<ServerState>, rid: &str, player_id: &str, username: &str) {
    info!(
        "[disconnect] '{}' disconnected from lobby room {} -- treating as leave",
        username,
        &rid[..8]
    );

    let remove_hosted_room = state
        .rooms
        .get(rid)
        .map(|room| room.is_host(player_id) && !room.host_is_player())
        .unwrap_or(false);
    if remove_hosted_room {
        info!(
            "[cleanup] hosted lobby room {} lost its non-playing host -- removing",
            &rid[..8]
        );
        remove_room_and_clear_sessions(state, rid, GameEndReason::HostLost);
        return;
    }

    let room_empty = {
        if let Some(mut room) = state.rooms.get_mut(rid) {
            room.remove_participant(player_id);
            let empty = room.is_empty();
            if !empty && room.players.is_empty() {
                room.reset_lobby_settings();
            }
            empty
        } else {
            false
        }
    };

    if let Some(mut player) = state.players.get_mut(player_id) {
        player.room_id = None;
    }

    if room_empty {
        info!(
            "[cleanup] lobby room {} is now empty -- removing",
            &rid[..8]
        );
        remove_room_and_clear_sessions(state, rid, GameEndReason::Abandoned);
    } else {
        broadcast_to_room(
            state,
            rid,
            &ServerMessage::PlayerLeft {
                room_id: rid.to_string(),
                username: username.to_string(),
            },
        );
        let room = state.rooms.get(rid).map(|room| room.to_room_info());
        if let Some(room) = room {
            broadcast_to_room(state, rid, &ServerMessage::RoomUpdate { room });
        }
        broadcast_room_transport(state, rid);
    }

    info!("[cleanup] '{}' removed (disconnected from lobby)", username);
    state.players.remove(player_id);
}

/// Explicit leave by the authenticated non-playing Forge host. Commit the
/// durable invalidation under the same room guard as removal, then notify
/// the former members and release their sessions.
pub(crate) fn remove_owned_hosted_room(
    state: &Arc<ServerState>, room_id: &str, player_id: &str,
) -> Result<bool, crate::error::ServerError> {
    let mut error = None;
    let removed = state.rooms.remove_if(room_id, |_, room| {
        if !crate::recovery::ordinary_hosted_forge(room) || !room.is_host(player_id) {
            return false;
        }
        if let Err(e) = crate::recovery::remove_before_room_loss(state, room) {
            error = Some(e);
            return false;
        }
        true
    });
    if let Some(e) = error { return Err(e); }
    let Some((_, room)) = removed else { return Ok(false); };
    if room.status != RoomStatus::Lobby {
        let aborted = ServerMessage::GameAborted { room_id: room_id.into() };
        if let Ok(json) = serde_json::to_string(&aborted) {
            for pid in room.connected_player_ids() {
                if pid != player_id { emit_to(state, &pid, &aborted, &json); }
            }
        }
    }
    clear_removed_room(state, room, GameEndReason::HostLost);
    Ok(true)
}

pub fn remove_room_and_clear_sessions(
    state: &Arc<ServerState>,
    room_id: &str,
    reason: GameEndReason,
) {
    let Some((_, room)) = state.rooms.remove_if(room_id, |_, room| {
        (reason != GameEndReason::StaleExpired || room_is_stale(state, room, Instant::now()))
            && crate::recovery::remove_before_room_loss(state, room).is_ok()
    }) else {
        return;
    };
    clear_removed_room(state, room, reason);
}

fn clear_removed_room(state: &Arc<ServerState>, room: Room, reason: GameEndReason) {
    if let Some(replay) = room
        .replay
        .as_ref()
        .filter(|_| room.status != RoomStatus::Finished)
    {
        analytics::emit_game_ended(&state.analytics, &room, replay, reason);
    }
    if let Some(parent_id) = &room.parent_limited_room {
        if let Some(mut parent) = state.rooms.get_mut(parent_id) {
            parent.limited_matches.retain(|id| id != &room.room_id);
        }
    }
    for child_id in &room.limited_matches {
        let active = state
            .rooms
            .get(child_id)
            .is_some_and(|child| child.status == RoomStatus::InGame);
        if active {
            broadcast_to_room(
                state,
                child_id,
                &ServerMessage::GameAborted {
                    room_id: child_id.clone(),
                },
            );
        }
        if let Some((_, child)) = state.rooms.remove(child_id) {
            clear_removed_room(state, child, reason);
        }
    }
    release_room_sessions(state, &room.room_id, room.parent_limited_room.as_deref());
}

fn release_room_sessions(state: &Arc<ServerState>, room_id: &str, parent_id: Option<&str>) {
    let player_ids = state
        .players
        .iter()
        .filter_map(|entry| {
            entry
                .value()
                .room_id
                .as_deref()
                .is_some_and(|rid| rid == room_id)
                .then(|| entry.key().clone())
        })
        .collect::<Vec<_>>();
    for player_id in player_ids {
        release_room_session(state, room_id, &player_id, parent_id);
    }
}

fn release_room_session(
    state: &Arc<ServerState>,
    room_id: &str,
    player_id: &str,
    parent_id: Option<&str>,
) {
    let parent = parent_id.and_then(|id| state.rooms.get(id)).filter(|room| {
        room.is_limited_session() && room.players.iter().any(|seat| seat.player_id == player_id)
    });
    state.players.remove_if_mut(player_id, |_, player| {
        if player.room_id.as_deref() != Some(room_id) {
            return false;
        }
        if let Some(parent) = &parent {
            player.room_id = Some(parent.room_id.clone());
            false
        } else if player.connected {
            player.room_id = None;
            false
        } else {
            true
        }
    });
}

#[cfg(test)]
mod reconnect_expiry_tests {
    use super::*;

    #[test]
    fn stale_room_cleanup_cannot_expire_a_long_reconnect_window_early() {
        assert_eq!(disconnected_room_grace(90), Duration::from_secs(3600));
        assert_eq!(disconnected_room_grace(86_400), Duration::from_secs(86_405));
    }
}

#[cfg(test)]
mod lobby_seat_tests {
    use super::*;
    use crate::protocol::{EngineKind, GameFormat, PROTOCOL_VERSION};

    const HOST: &str = "00000000-0000-4000-8000-000000000001";
    const ALEX: &str = "00000000-0000-4000-8000-000000000002";
    const DOT: &str = "00000000-0000-4000-8000-000000000003";

    fn connect(state: &Arc<ServerState>, name: &str) {
        let (sender, _) = tokio::sync::mpsc::unbounded_channel();
        let player = crate::state::ConnectedPlayer {
            player_id: name.into(),
            username: name.into(),
            room_id: None,
            sender,
            last_client_rtt_ms: None,
            connected: true,
            generation: 0,
            last_seen: Instant::now(),
            disconnected_at: None,
            is_service: name == HOST,
            identity: vec![crate::identity::SessionIdentity::Device("a".repeat(64))],
            name_verified: false,
            qualification: None,
            avatar_url: None,
            client: Default::default(),
            local_game: None,
            last_chat_at: None,
            client_ip: String::new(),
            seal: None,
        };
        state.players.insert(name.into(), player);
    }

    fn state() -> ServerState {
        let analytics = crate::analytics::AnalyticsHandle::disabled();
        ServerState::new("fixture".into(), 4, None, analytics, None, None)
    }

    fn table(state: ServerState, players: &[&str]) -> (Arc<ServerState>, String) {
        let state = Arc::new(state);
        connect(&state, HOST);
        let (info, _) = lobby::create_room_sync(
            &state, HOST, "Table".into(), 4, GameFormat::Commander, PROTOCOL_VERSION,
            true, EngineKind::Forge, None, None, None, None, Some(90), None, None,
        )
        .unwrap();
        for player in players {
            connect(&state, player);
            lobby::join_room_sync(&state, player, &info.room_id, false, false, None, None).unwrap();
        }
        (state, info.room_id)
    }

    #[tokio::test(start_paused = true)]
    async fn a_game_started_without_a_player_grants_the_whole_reconnect_window() {
        use std::os::unix::fs::DirBuilderExt;
        let root = std::env::temp_dir().join(format!("relay-lobby-{}", uuid::Uuid::new_v4()));
        std::fs::DirBuilder::new().mode(0o700).create(&root).unwrap();
        let (state, room_id) = table(state().with_recovery_store(root.clone()).unwrap(), &[ALEX, DOT]);
        for seat in &mut state.rooms.get_mut(&room_id).unwrap().players {
            seat.ready = true;
            seat.selected_deck_name = Some("deck".into());
            seat.selected_deck = Some(Default::default());
        }
        mark_disconnected(&state, ALEX, 0);
        tokio::time::sleep(Duration::from_secs(120)).await;
        let long_ago = Instant::now().checked_sub(Duration::from_secs(120));
        state.players.get_mut(ALEX).unwrap().disconnected_at = long_ago;

        let unresolved = root.join(format!("{room_id}.json"));
        std::fs::write(&unresolved, "").unwrap();
        assert!(lobby::start_game_sync(&state, DOT, None).is_err());
        assert_eq!(state.players.get(ALEX).unwrap().disconnected_at, long_ago);
        std::fs::remove_file(&unresolved).unwrap();

        lobby::start_game_sync(&state, DOT, None).unwrap();
        let away = state.players.get(ALEX).unwrap().disconnected_at.unwrap().elapsed();
        assert!(away < Duration::from_secs(60), "absence counts from the start: {away:?}");
        let seats = || state.rooms.get(&room_id).unwrap().players.len();
        tokio::time::sleep(Duration::from_secs(85)).await;
        assert_eq!(seats(), 2);
        tokio::time::sleep(Duration::from_secs(15)).await;
        assert_eq!(seats(), 1, "the reconnect window is over");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test(start_paused = true)]
    async fn the_long_retention_ends_with_the_game() {
        for held in [true, false] {
            let (state, room_id) = table(state(), &[ALEX, DOT]);
            {
                let mut room = state.rooms.get_mut(&room_id).unwrap();
                room.reconnect_timeout_s = 86_400;
                room.status = if held { RoomStatus::InGame } else { RoomStatus::Finished };
            }
            let seats = || state.rooms.get(&room_id).unwrap().players.len();
            mark_disconnected(&state, DOT, 0);
            tokio::time::sleep(LOBBY_DISCONNECTED_GRACE - Duration::from_secs(10)).await;
            assert_eq!(seats(), 2);
            tokio::time::sleep(Duration::from_secs(20)).await;
            assert_eq!(seats(), if held { 2 } else { 1 });

            state.rooms.get_mut(&room_id).unwrap().set_connected(ALEX, false);
            state.players.get_mut(ALEX).unwrap().connected = false;
            state.rooms.get_mut(&room_id).unwrap().humanless_since =
                Instant::now().checked_sub(LOBBY_DISCONNECTED_GRACE);
            cleanup_stale_state(&state);
            let reopened = state.rooms.get(&room_id).unwrap().status == RoomStatus::Lobby;
            assert_eq!(reopened, !held);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_held_lobby_seat_is_freed_only_after_its_own_absence() {
        let (state, room_id) = table(state(), &[ALEX]);
        let seats = || state.rooms.get(&room_id).unwrap().players.len();

        mark_disconnected(&state, ALEX, 0);
        tokio::time::sleep(LOBBY_DISCONNECTED_GRACE - Duration::from_secs(10)).await;
        assert_eq!(seats(), 1);
        {
            let mut player = state.players.get_mut(ALEX).unwrap();
            player.connected = true;
            player.disconnected_at = None;
        }
        mark_disconnected(&state, ALEX, 0);
        tokio::time::sleep(Duration::from_secs(60)).await;
        assert_eq!(seats(), 1, "the first deadline is void");
        assert_eq!(state.rooms.get(&room_id).unwrap().format, GameFormat::Commander);

        tokio::time::sleep(LOBBY_DISCONNECTED_GRACE).await;
        assert_eq!(seats(), 0);
        assert_eq!(state.rooms.get(&room_id).unwrap().format, GameFormat::Any);
        assert!(!state.players.contains_key(ALEX));
    }

    #[tokio::test(start_paused = true)]
    async fn a_seat_absent_before_the_end_keeps_five_minutes_and_a_bot_does_not_cancel_rematch() {
        const BOT: &str = "00000000-0000-4000-8000-000000000004";
        for hold in ["expires", "reconnect", "rekey"] {
            let (state, room_id) = table(state(), &[ALEX, DOT]);
            connect(&state, BOT);
            lobby::join_room_sync(&state, BOT, &room_id, false, true, None, None).unwrap();
            {
                let mut room = state.rooms.get_mut(&room_id).unwrap();
                room.reconnect_timeout_s = 90;
                room.status = RoomStatus::InGame;
            }
            mark_disconnected(&state, BOT, 0);
            {
                let mut room = state.rooms.get_mut(&room_id).unwrap();
                room.reconnect_timeout_s = 86_400;
                room.rematch = Some(crate::protocol::RematchInfo {
                    game_id: "game".into(),
                    players: vec![crate::protocol::RematchPlayerInfo {
                        username: ALEX.into(),
                        intent: crate::protocol::RematchIntent::Deciding,
                    }],
                    cancelled: false,
                });
            }
            mark_disconnected(&state, DOT, 0);
            state.players.get_mut(DOT).unwrap().disconnected_at =
                Instant::now().checked_sub(Duration::from_secs(600));
            {
                let mut room = state.rooms.get_mut(&room_id).unwrap();
                room.status = RoomStatus::Finished;
                room.finished_at = Some(tokio::time::Instant::now());
            }
            release_absent_seats(&state, &room_id);

            let seated = |name: &str| {
                state
                    .rooms
                    .get(&room_id)
                    .unwrap()
                    .players
                    .iter()
                    .any(|seat| seat.username == name)
            };
            let cancelled = || {
                state
                    .rooms
                    .get(&room_id)
                    .unwrap()
                    .rematch
                    .as_ref()
                    .unwrap()
                    .cancelled
            };
            tokio::time::sleep(Duration::from_secs(1)).await;
            assert!(seated(DOT) && seated(BOT), "{hold}: present immediately after finish");
            assert!(!cancelled(), "{hold}");

            tokio::time::sleep(Duration::from_secs(99)).await;
            assert!(seated(BOT), "{hold}: an absent bot is not forfeited");
            assert!(!cancelled(), "{hold}: the bot must not cancel rematch");
            assert!(seated(DOT), "{hold}: still reconnectable before five minutes");
            match hold {
                "reconnect" => {
                    let mut player = state.players.get_mut(DOT).unwrap();
                    player.connected = true;
                    player.disconnected_at = None;
                    drop(player);
                    state.rooms.get_mut(&room_id).unwrap().set_connected(DOT, true);
                }
                "rekey" => {
                    state
                        .rooms
                        .get_mut(&room_id)
                        .unwrap()
                        .players
                        .iter_mut()
                        .find(|seat| seat.username == DOT)
                        .unwrap()
                        .player_id = "rekeyed".into();
                }
                _ => {}
            }
            tokio::time::sleep(Duration::from_secs(199)).await;
            assert!(seated(DOT) && seated(BOT), "{hold}: held at 299s");
            assert!(!cancelled(), "{hold}");
            assert!(lobby::return_to_lobby_sync(&state, ALEX, "game").is_err());
            tokio::time::sleep(Duration::from_secs(2)).await;
            assert!(seated(BOT), "{hold}");
            if hold == "expires" {
                assert!(!seated(DOT), "{hold}: free only after five minutes");
                assert!(cancelled());
                lobby::return_to_lobby_sync(&state, ALEX, "game").unwrap();
                assert_eq!(state.rooms.get(&room_id).unwrap().status, RoomStatus::Lobby);
            } else {
                assert!(seated(DOT), "{hold}: reconnect or rekey disarms the forfeit");
                assert!(!cancelled(), "{hold}");
            }
        }
    }

    #[tokio::test(start_paused = true)]
    async fn an_in_game_forfeit_cannot_cut_the_post_finish_hold_short() {
        let (state, room_id) = table(state(), &[ALEX, DOT]);
        {
            let mut room = state.rooms.get_mut(&room_id).unwrap();
            room.reconnect_timeout_s = 86_400;
            room.status = RoomStatus::InGame;
        }
        mark_disconnected(&state, DOT, 0);
        // 86_405s grace, so 200s remain when the game ends.
        tokio::time::sleep(Duration::from_secs(86_205)).await;
        {
            let mut room = state.rooms.get_mut(&room_id).unwrap();
            room.status = RoomStatus::Finished;
            room.finished_at = Some(tokio::time::Instant::now());
        }
        release_absent_seats(&state, &room_id);
        let seated = || {
            state
                .rooms
                .get(&room_id)
                .unwrap()
                .players
                .iter()
                .any(|seat| seat.username == DOT)
        };
        tokio::time::sleep(Duration::from_secs(250)).await;
        assert!(seated(), "the in-game timer was due 200s after the finish");
        tokio::time::sleep(Duration::from_secs(51)).await;
        assert!(!seated());
    }

    #[tokio::test(start_paused = true)]
    async fn finish_between_disconnect_and_timer_preserves_the_full_hold() {
        let (state, room_id) = table(state(), &[ALEX, DOT]);
        {
            let mut room = state.rooms.get_mut(&room_id).unwrap();
            room.status = RoomStatus::InGame;
            room.reconnect_timeout_s = 90;
        }
        FINISH_BEFORE_ARM.set(true);
        mark_disconnected(&state, DOT, 0);
        assert!(!FINISH_BEFORE_ARM.get());
        let seated = || {
            state.rooms.get(&room_id).unwrap().players.iter().any(|s| s.player_id == DOT)
        };
        tokio::time::sleep(Duration::from_secs(96)).await;
        assert!(seated(), "the 95s disconnect timer cut the finish hold short");
        tokio::time::sleep(Duration::from_secs(203)).await;
        assert!(seated());
        tokio::time::sleep(Duration::from_secs(2)).await;
        assert!(!seated());
    }

    #[tokio::test(start_paused = true)]
    async fn finish_between_timer_and_lock_preserves_the_full_hold() {
        let (state, room_id) = table(state(), &[ALEX, DOT]);
        state.rooms.get_mut(&room_id).unwrap().status = RoomStatus::InGame;
        mark_disconnected(&state, DOT, 0);
        FINISH_BEFORE_LOCK.set(true);
        let seats = || state.rooms.get(&room_id).unwrap().players.len();
        tokio::time::sleep(Duration::from_secs(96)).await;
        assert!(!FINISH_BEFORE_LOCK.get());
        assert_eq!(seats(), 2, "finish won the room lock");
        tokio::time::sleep(Duration::from_secs(298)).await;
        assert_eq!(seats(), 2);
        tokio::time::sleep(Duration::from_secs(2)).await;
        assert_eq!(seats(), 1);
    }

    #[tokio::test(start_paused = true)]
    async fn a_disconnect_after_the_finish_keeps_its_own_grace() {
        let (state, room_id) = table(state(), &[ALEX, DOT]);
        {
            let mut room = state.rooms.get_mut(&room_id).unwrap();
            room.reconnect_timeout_s = 90;
            room.status = RoomStatus::Finished;
            room.finished_at = Some(tokio::time::Instant::now());
        }
        mark_disconnected(&state, DOT, 0);
        let seats = || state.rooms.get(&room_id).unwrap().players.len();
        tokio::time::sleep(Duration::from_secs(94)).await;
        assert_eq!(seats(), 2);
        tokio::time::sleep(Duration::from_secs(5)).await;
        assert_eq!(seats(), 1, "a later disconnect is not stretched to the finish hold");
    }
}
