//! Opt-in durable authority for ordinary hosted Forge games. The host's
//! existing journal is the only engine history; no prompts, board states or
//! pending inputs are written here.
use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::PathBuf;
use std::time::{Duration, Instant};
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;

use crate::identity::SessionIdentity;
use crate::protocol::{EngineKind, GameFormat, PlayerDeckInfo, RoomStatus, PROTOCOL_VERSION};
use crate::replay::GameReplayCache;
use crate::room::{Room, RoomSlot};
use crate::state::{ConnectedPlayer, ServerState};
use crate::error::ServerError;

const MAX_RECORD_BYTES: u64 = 16 * 1024 * 1024;
const MAX_TIMEOUT: u32 = 24 * 60 * 60;
const HEARTBEAT_MARGIN: i64 = 120;

fn invalid() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "invalid retained relay authority")
}
fn now() -> i64 { chrono::Utc::now().timestamp() }
fn is_uuid(s: &str) -> bool { uuid::Uuid::parse_str(s).is_ok() }

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Owner {
    player_id: String,
    username: String,
    identity: Vec<SessionIdentity>,
    service: bool,
    name_verified: bool,
    // None means connected at the last durable observation. Explicitly
    // disconnected owners retain their own original deadline across restarts.
    reconnect_until: Option<i64>,
}

impl Owner {
    fn capture(state: &ServerState, room_id: &str, player_id: &str, username: &str) -> Option<Self> {
        let p = state.players.get(player_id)?;
        if p.room_id.as_deref() != Some(room_id) || p.username != username
            || p.identity.is_empty()
        { return None; }
        Some(Self { player_id: player_id.into(), username: username.into(),
            identity: p.identity.clone(), service: p.is_service, name_verified: p.name_verified,
            reconnect_until: None })
    }

    fn valid(&self) -> bool {
        is_uuid(&self.player_id) && !self.username.trim().is_empty()
            && !self.identity.is_empty() && self.identity.iter().all(|i| match i {
                SessionIdentity::Account(sub) => !sub.is_empty(),
                SessionIdentity::Device(hash) => hash.len() == 64
                    && hash.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()),
            })
    }

    fn restore(&self, room_id: &str, disconnected_at: Instant) -> ConnectedPlayer {
        let (sender, rx) = mpsc::unbounded_channel();
        drop(rx);
        ConnectedPlayer {
            player_id: self.player_id.clone(), username: self.username.clone(),
            room_id: Some(room_id.into()), sender, last_client_rtt_ms: None,
            connected: false, generation: 0, last_seen: disconnected_at,
            disconnected_at: Some(disconnected_at), is_service: self.service,
            identity: self.identity.clone(), name_verified: self.name_verified,
            qualification: None, avatar_url: None, client: Default::default(),
            local_game: None, last_chat_at: None, client_ip: String::new(), seal: None,
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Seat {
    owner: Owner,
    seat_index: u8,
    is_bot: bool,
}

/// Only frozen start metadata and relay-owned permissions. Decks appear once
/// here, so the existing strict retained-room comparison can be reused.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Record {
    version: u8,
    room_id: String,
    room_name: String,
    protocol_version: u32,
    resume_token: String,
    host: Owner,
    max_players: u8,
    format: GameFormat,
    official: bool,
    password: Option<String>,
    allow_spectators: bool,
    reconnect_timeout_s: u32,
    table_style: Option<String>,
    auto_start: bool,
    matchmade_bracket: Option<u8>,
    matchmade_bot_fill: bool,
    pool_max_players: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    chat_session: Option<String>,
    game_id: String,
    starting_life: i32,
    seats: Vec<Seat>,
    decks: Vec<PlayerDeckInfo>,
    expires_at: i64,
}

impl Record {
    fn validate(&self) -> io::Result<()> {
        if self.version != 2 || self.protocol_version != PROTOCOL_VERSION
            || !is_uuid(&self.room_id) || !is_uuid(&self.game_id)
            || !is_uuid(&self.resume_token) || !self.host.valid() || !self.host.service
            || !self.host.identity.iter().any(|i| matches!(i, SessionIdentity::Device(_)))
            || !(2..=8).contains(&self.max_players) || self.format == GameFormat::Any
            || !(10..=MAX_TIMEOUT).contains(&self.reconnect_timeout_s)
            || self.seats.len() < 2 || self.seats.len() > self.max_players as usize
            || self.seats.len() != self.decks.len()
            || self.seats.iter().all(|s| s.is_bot)
            || self.expires_at <= 0
            || self.expires_at > now().saturating_add(i64::from(MAX_TIMEOUT) + HEARTBEAT_MARGIN)
            || self.owners().any(|owner| owner.reconnect_until.is_some_and(|until|
                until <= 0 || until > self.expires_at))
        { return Err(invalid()); }
        let mut names = HashSet::from([self.host.username.as_str()]);
        let mut ids = HashSet::from([self.host.player_id.as_str()]);
        let mut indices = HashSet::new();
        for (seat, deck) in self.seats.iter().zip(&self.decks) {
            if !seat.owner.valid() || seat.owner.username != deck.username
                || seat.seat_index >= self.max_players || !indices.insert(seat.seat_index)
                || !names.insert(&seat.owner.username) || !ids.insert(&seat.owner.player_id)
            { return Err(invalid()); }
        }
        Ok(())
    }

    fn capture(state: &ServerState, room: &Room, replay: &GameReplayCache) -> Option<Self> {
        // The record holds relay sessions only, so it cannot restore an external seat.
        if !ordinary_hosted_forge(room) || !room.host_connected()
            || !room.external_seats.is_empty() { return None; }
        let host = Owner::capture(state, &room.room_id, &room.host_player_id, &room.host_username)?;
        let seats = room.players.iter().map(|s| Some(Seat {
            owner: Owner::capture(state, &room.room_id, &s.player_id, &s.username)?,
            seat_index: s.seat_index, is_bot: s.is_bot,
        })).collect::<Option<Vec<_>>>()?;
        let mut record = Self { version: 2, room_id: room.room_id.clone(),
            room_name: room.room_name.clone(), protocol_version: room.protocol_version,
            resume_token: room.resume_token.clone(), host,
            max_players: room.max_players, format: room.format.clone(), official: room.official,
            password: room.password.clone(), allow_spectators: room.allow_spectators,
            reconnect_timeout_s: room.reconnect_timeout_s, table_style: room.table_style.clone(),
            auto_start: room.auto_start, matchmade_bracket: room.matchmade_bracket,
            matchmade_bot_fill: room.matchmade_bot_fill, pool_max_players: room.pool_max_players,
            chat_session: Some(room.chat_session.clone()),
            game_id: replay.game_id.clone(),
            starting_life: replay.starting_life, seats, decks: replay.player_decks.clone(),
            expires_at: now() + i64::from(room.reconnect_timeout_s) + HEARTBEAT_MARGIN };
        // A lobby seat is held for a while, so a game can start without its player.
        for seat in &room.players {
            if state.players.get(&seat.player_id)?.disconnected_at.is_some() {
                record.disconnect_owner_at(&seat.player_id, now()).ok()?;
            }
        }
        record.validate().ok()?;
        Some(record)
    }

    fn owners(&self) -> impl Iterator<Item = &Owner> {
        std::iter::once(&self.host).chain(self.seats.iter().map(|seat| &seat.owner))
    }

    fn owner_mut(&mut self, player_id: &str) -> Option<&mut Owner> {
        if self.host.player_id == player_id { Some(&mut self.host) }
        else { self.seats.iter_mut().find(|seat| seat.owner.player_id == player_id)
            .map(|seat| &mut seat.owner) }
    }

    fn disconnect_owner_at(&mut self, player_id: &str, at: i64) -> Result<bool, ServerError> {
        let deadline = at + i64::from(self.reconnect_timeout_s) + crate::cleanup::RECONNECT_ABORT_MARGIN.as_secs() as i64;
        let horizon = at + i64::from(self.reconnect_timeout_s) + HEARTBEAT_MARGIN;
        let owner = self.owner_mut(player_id).ok_or(ServerError::RecoveryUnavailable)?;
        if owner.reconnect_until.is_some() {
            return Ok(false); // duplicate teardown cannot restart the grace period
        }
        owner.reconnect_until = Some(deadline);
        self.expires_at = self.expires_at.max(horizon);
        Ok(true)
    }

    fn reconnect_owner_at(&mut self, player_id: &str, at: i64) -> Result<bool, ServerError> {
        let horizon = at + i64::from(self.reconnect_timeout_s) + HEARTBEAT_MARGIN;
        let owner = self.owner_mut(player_id).ok_or(ServerError::RecoveryUnavailable)?;
        if owner.reconnect_until.is_some_and(|until| until <= at) {
            return Err(ServerError::InvalidResumeToken);
        }
        if owner.reconnect_until.take().is_none() {
            return Ok(false);
        }
        self.expires_at = self.expires_at.max(horizon);
        Ok(true)
    }

    /// The heartbeat horizon is not any participant's reconnect deadline.
    /// Freeze implicit disconnects before publishing restored placeholders;
    /// otherwise another relay crash could grant those owners a fresh grace.
    /// A genuinely expired original seat remains unrecoverable in this
    /// frozen-roster format; do not resurrect that seat or its authority.
    fn prepare_restore_at(&mut self, at: i64) -> Option<bool> {
        if self.expires_at <= at
            || self.owners().any(|owner| owner.reconnect_until.is_some_and(|until| until <= at))
        {
            return None;
        }
        let deadline = (at + i64::from(self.reconnect_timeout_s) + crate::cleanup::RECONNECT_ABORT_MARGIN.as_secs() as i64)
            .min(self.expires_at);
        let mut changed = false;
        for owner in std::iter::once(&mut self.host)
            .chain(self.seats.iter_mut().map(|seat| &mut seat.owner))
        {
            if owner.reconnect_until.is_none() {
                owner.reconnect_until = Some(deadline);
                changed = true;
            }
        }
        Some(changed)
    }

    fn restore(self, state: &ServerState, at: i64) -> io::Result<()> {
        let grace = Duration::from_secs(u64::from(self.reconnect_timeout_s)
            + crate::cleanup::RECONNECT_ABORT_MARGIN.as_secs());
        let instant = Instant::now();
        let mut room = Room::new(self.room_id.clone(), self.room_name, self.protocol_version,
            self.host.player_id.clone(), self.host.username.clone(), self.max_players, self.format,
            EngineKind::Forge, false, None, None, self.official, self.password,
            self.reconnect_timeout_s, self.table_style);
        room.resume_token = self.resume_token;
        room.allow_spectators = self.allow_spectators;
        room.auto_start = self.auto_start;
        room.matchmade_bracket = self.matchmade_bracket;
        room.matchmade_bot_fill = self.matchmade_bot_fill;
        room.pool_max_players = self.pool_max_players;
        if let Some(session) = self.chat_session {
            room.chat_session = session;
        }
        room.set_connected(&self.host.player_id, false);
        room.status = RoomStatus::InGame;
        room.game_started = true;
        room.recovery_until = Some(self.expires_at);
        let mut owners = vec![self.host];
        for (seat, deck) in self.seats.into_iter().zip(&self.decks) {
            room.players.push(RoomSlot {
                player_id: seat.owner.player_id.clone(), username: seat.owner.username.clone(),
                seat_index: seat.seat_index, ready: true, connected: false, is_bot: seat.is_bot,
                selected_deck_name: Some(deck.deck_name.clone()), selected_deck: Some(deck.deck.clone()),
                published_deck_id: deck.published_deck_id.clone(),
                selected_commander_name: deck.commander_name.clone(), avatar_url: deck.avatar_url.clone(),
            });
            owners.push(seat.owner);
        }
        room.replay = Some(GameReplayCache::new(self.game_id, room.player_usernames(),
            self.decks, room.human_player_usernames(), self.starting_life));
        // Startup only: validate every cross-room identity before making it visible.
        if state.rooms.contains_key(&room.room_id) || state.rooms.len() >= state.max_rooms
            || owners.iter().any(|o| state.players.contains_key(&o.player_id)
                || state.session_by_username(&o.username).is_some())
        { return Err(invalid()); }
        for owner in owners {
            let until = owner.reconnect_until.ok_or_else(invalid)?;
            let remaining = Duration::from_secs(until.saturating_sub(at).max(0) as u64);
            let elapsed = grace.saturating_sub(remaining);
            let disconnected_at = instant.checked_sub(elapsed).unwrap_or(instant);
            state.players.insert(owner.player_id.clone(), owner.restore(&room.room_id, disconnected_at));
        }
        state.rooms.insert(room.room_id.clone(), room);
        Ok(())
    }
}

pub(crate) fn ordinary_hosted_forge(room: &Room) -> bool {
    room.hosted && room.engine == EngineKind::Forge && !room.host_is_player()
        && room.draft_config.is_none() && room.sealed_config.is_none()
        && room.parent_limited_room.is_none() && room.limited_session_id.is_none()
}

pub struct Store {
    root: PathBuf,
    _lock: File,
}

impl Store {
    #[cfg(unix)]
    pub(crate) fn open(root: PathBuf) -> io::Result<Self> {
        use std::os::unix::fs::{MetadataExt, PermissionsExt};
        let m = fs::symlink_metadata(&root)?;
        if !root.is_absolute() || !m.is_dir() || m.permissions().mode() & 0o077 != 0 {
            return Err(invalid());
        }
        let lock = File::open(&root)?;
        let actual = lock.metadata()?;
        if !actual.is_dir() || actual.dev() != m.dev() || actual.ino() != m.ino()
            || actual.permissions().mode() & 0o077 != 0 { return Err(invalid()); }
        if !fs4::fs_std::FileExt::try_lock_exclusive(&lock)? {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, "relay authority directory already owned"));
        }
        Ok(Self { root, _lock: lock })
    }

    #[cfg(not(unix))]
    pub(crate) fn open(_root: PathBuf) -> io::Result<Self> {
        Err(io::Error::new(io::ErrorKind::Unsupported, "durable relay authority requires Unix"))
    }

    fn path(&self, room_id: &str) -> io::Result<PathBuf> {
        if !is_uuid(room_id) { return Err(invalid()); }
        Ok(self.root.join(format!("{room_id}.json")))
    }

    fn sync_root(&self) -> io::Result<()> { self._lock.sync_all() }

    fn read(&self, room_id: &str) -> io::Result<Record> {
        let path = self.path(room_id)?;
        let before = fs::symlink_metadata(&path)?;
        if !before.is_file() || before.len() > MAX_RECORD_BYTES { return Err(invalid()); }
        let f = File::open(&path)?;
        #[cfg(unix)] {
            use std::os::unix::fs::{MetadataExt, PermissionsExt};
            let root = self._lock.metadata()?;
            let actual = f.metadata()?;
            if !actual.is_file() || actual.uid() != root.uid() || actual.nlink() != 1
                || actual.permissions().mode() & 0o077 != 0 || actual.ino() != before.ino()
                || actual.dev() != before.dev() { return Err(invalid()); }
        }
        let mut data = Vec::new();
        f.take(MAX_RECORD_BYTES + 1).read_to_end(&mut data)?;
        if data.len() as u64 > MAX_RECORD_BYTES { return Err(invalid()); }
        let record: Record = serde_json::from_slice(&data).map_err(|_| invalid())?;
        if record.room_id != room_id { return Err(invalid()); }
        record.validate()?;
        Ok(record)
    }

    fn write(&self, record: &Record) -> io::Result<()> {
        record.validate()?;
        let bytes = serde_json::to_vec(record).map_err(|_| invalid())?;
        if bytes.len() as u64 > MAX_RECORD_BYTES { return Err(invalid()); }
        let path = self.path(&record.room_id)?;
        let tmp = self.root.join(format!(".pending-{}", uuid::Uuid::new_v4()));
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)] {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let result = (|| {
            let mut file = options.open(&tmp)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
            fs::rename(&tmp, &path)?;
            self.sync_root()
        })();
        if result.is_err() { let _ = fs::remove_file(&tmp); }
        result
    }

    pub(crate) fn remove(&self, room_id: &str) -> io::Result<()> {
        match fs::remove_file(self.path(room_id)?) {
            Ok(()) => self.sync_root(),
            Err(e) if e.kind() == io::ErrorKind::NotFound => self.sync_root(),
            Err(e) => Err(e),
        }
    }

    pub(crate) fn restore_all(&self, state: &ServerState) -> io::Result<()> {
        // Snapshot names before rewriting records; directory iteration must
        // not observe this recovery pass's temporary files or renames.
        let entries = fs::read_dir(&self.root)?.collect::<io::Result<Vec<_>>>()?;
        for entry in entries {
            let name = entry.file_name();
            let name = name.to_str().ok_or_else(invalid)?;
            if let Some(id) = name.strip_prefix(".pending-") {
                if !is_uuid(id) || !entry.file_type()?.is_file() { return Err(invalid()); }
                fs::remove_file(entry.path())?;
                continue;
            }
            let id = name.strip_suffix(".json").ok_or_else(invalid)?;
            let mut record = self.read(id)?;
            let at = now();
            match record.prepare_restore_at(at) {
                None => self.remove(id)?,
                Some(changed) => {
                    if changed { self.write(&record)?; }
                    record.restore(state, at)?;
                }
            }
        }
        self.sync_root()
    }
}

fn storage_error(error: io::Error) -> ServerError {
    tracing::error!(kind=?error.kind(), "relay authority persistence failed");
    ServerError::RecoveryUnavailable
}

pub(crate) fn retain_start(state: &ServerState, room: &mut Room, replay: &GameReplayCache) -> Result<(), ServerError> {
    let Some(store) = &state.recovery else { return Ok(()); };
    if !ordinary_hosted_forge(room) { return Ok(()); }
    // Preserve compatibility with legacy clients that have no identity proof;
    // such games are explicitly NOT recoverable across relay loss.
    let Some(record) = Record::capture(state, room, replay) else {
        tracing::warn!(room_id=%room.room_id, "hosted game lacks complete durable identity bindings");
        return Ok(());
    };
    // A start must never overwrite a previous, unresolved authority record.
    match fs::symlink_metadata(store.path(&room.room_id).map_err(storage_error)?) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(storage_error(e)),
        Ok(_) => return Err(ServerError::RecoveryUnavailable),
    }
    if let Err(e) = store.write(&record) {
        // No GameStarted has been published. Best effort cleanup of an
        // uncertain rename; a remaining record still blocks a new start.
        let _ = store.remove(&room.room_id);
        return Err(storage_error(e));
    }
    room.recovery_until = Some(record.expires_at);
    Ok(())
}

pub(crate) fn invalidate(state: &ServerState, room: &mut Room) -> Result<(), ServerError> {
    remove_before_room_loss(state, room)?;
    room.recovery_until = None;
    Ok(())
}

pub(crate) fn remove_before_room_loss(state: &ServerState, room: &Room) -> Result<(), ServerError> {
    if room.recovery_until.is_some() {
        state.recovery.as_ref().ok_or(ServerError::RecoveryUnavailable)?
            .remove(&room.room_id).map_err(storage_error)?;
    }
    Ok(())
}

/// Serialize identity changes with start and terminal room operations. Existing
/// session reclaim still verifies ownership before invoking this function.
pub(crate) fn before_reclaim(state: &ServerState, player_id: &str, room_id: Option<&str>,
    identities: &[SessionIdentity], name_verified: bool, service: bool, claimed: bool) -> Result<(), ServerError>
{
    let mut room = room_id.and_then(|rid| state.rooms.get_mut(rid));
    if let Some(room) = &mut room {
        // A shared server key or a matching display name cannot establish
        // ownership of an already committed hosted seat. Check under the
        // same room guard as the durable start snapshot, even if the old
        // client never supplied a proof or persistence is disabled.
        if ordinary_hosted_forge(room)
            && matches!(room.status, RoomStatus::InGame | RoomStatus::Finished)
            && (room.is_host(player_id) || room.players.iter().any(|s| s.player_id == player_id))
            && (!claimed || !state.players.get(player_id).is_some_and(|p| p.is_service == service))
        {
            return Err(ServerError::InvalidResumeToken);
        }
        if room.recovery_until.is_some() && (room.is_host(player_id)
            || room.players.iter().any(|s| s.player_id == player_id))
        {
            let store = state.recovery.as_ref().ok_or(ServerError::RecoveryUnavailable)?;
            let mut record = store.read(&room.room_id).map_err(storage_error)?;
            let game = room.replay.as_ref().ok_or(ServerError::RecoveryUnavailable)?;
            if record.game_id != game.game_id || Some(record.expires_at) != room.recovery_until { return Err(ServerError::RecoveryUnavailable); }
            let owner = record.owner_mut(player_id).ok_or(ServerError::RecoveryUnavailable)?;
            if owner.service != service || !crate::identity::same_owner(&owner.identity, identities) {
                return Err(ServerError::InvalidResumeToken);
            }
            let changed = owner.identity != identities || owner.name_verified != name_verified;
            if changed {
                owner.identity = identities.to_vec();
                owner.name_verified = name_verified;
            }
            if record.reconnect_owner_at(player_id, now())? || changed {
                store.write(&record).map_err(storage_error)?;
                room.recovery_until = Some(record.expires_at);
            }
        }
    }
    // The room guard also covers games that are just about to start, so the
    // start snapshot cannot race a change of identity in the live session.
    if let Some(mut player) = state.players.get_mut(player_id) {
        if !identities.is_empty() { player.identity = identities.to_vec(); }
        player.name_verified = name_verified;
    }
    Ok(())
}

fn set_expiry(state: &ServerState, room: &mut Room, until: i64) -> Result<(), ServerError> {
    if room.recovery_until == Some(until) { return Ok(()); }
    let store = state.recovery.as_ref().ok_or(ServerError::RecoveryUnavailable)?;
    let mut record = store.read(&room.room_id).map_err(storage_error)?;
    if room.replay.as_ref().map(|r| r.game_id.as_str()) != Some(record.game_id.as_str())
        || Some(record.expires_at) != room.recovery_until {
        return Err(ServerError::RecoveryUnavailable);
    }
    record.expires_at = until;
    store.write(&record).map_err(storage_error)?;
    room.recovery_until = Some(until);
    Ok(())
}

pub(crate) fn note_disconnect(state: &ServerState, room_id: &str, player_id: &str) {
    if let Some(mut room) = state.rooms.get_mut(room_id) {
        if let Some(until) = room.recovery_until {
            if room.is_host(player_id) || room.players.iter().any(|s| s.player_id == player_id) {
                let result = (|| -> Result<(), ServerError> {
                    let store = state.recovery.as_ref().ok_or(ServerError::RecoveryUnavailable)?;
                    let mut record = store.read(room_id).map_err(storage_error)?;
                    if room.replay.as_ref().map(|r| r.game_id.as_str()) != Some(record.game_id.as_str())
                        || record.expires_at != until
                    {
                        return Err(ServerError::RecoveryUnavailable);
                    }
                    if record.disconnect_owner_at(player_id, now())? {
                        store.write(&record).map_err(storage_error)?;
                        room.recovery_until = Some(record.expires_at);
                    }
                    Ok(())
                })();
                // Disconnection itself cannot be refused. On a failed update
                // prefer losing recovery to extending stale authority.
                if result.is_err() { let _ = invalidate(state, &mut room); }
            }
        }
    }
}

pub(crate) fn refresh_connected(state: &ServerState, room: &mut Room) {
    if let Some(until) = room.recovery_until {
        // The live host can keep the heartbeat horizon current while other
        // seats disconnect. Their own durable deadlines are never extended.
        if room.status == RoomStatus::InGame && room.host_connected() {
            let deadline = now() + i64::from(room.reconnect_timeout_s) + HEARTBEAT_MARGIN;
            if deadline > until + 30 && set_expiry(state, room, deadline).is_err() {
                let _ = invalidate(state, room);
            }
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::{DirBuilderExt, PermissionsExt, symlink};
    use crate::protocol::Deck;

    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("relay-authority-{}", uuid::Uuid::new_v4()));
            fs::DirBuilder::new().mode(0o700).create(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn id() -> String { uuid::Uuid::new_v4().to_string() }
    fn device(c: char) -> SessionIdentity { SessionIdentity::Device(c.to_string().repeat(64)) }
    fn owner(username: &str, service: bool, identity: Vec<SessionIdentity>) -> Owner {
        Owner { player_id: id(), username: username.into(), service, name_verified: !service,
            identity, reconnect_until: None }
    }
    fn fixture() -> Record {
        let host = owner("host", true, vec![device('a')]);
        let seats = vec![
            Seat { owner: owner("human", false, vec![SessionIdentity::Account("account".into()), device('b')]), seat_index: 0, is_bot: false },
            Seat { owner: owner("bot", true, vec![device('c')]), seat_index: 2, is_bot: true },
        ];
        let decks = seats.iter().map(|s| PlayerDeckInfo {
            username: s.owner.username.clone(), deck_name: format!("{} deck", s.owner.username),
            deck: Deck { name: s.owner.username.clone(), ..Default::default() },
            published_deck_id: None, commander_name: None, avatar_url: None,
        }).collect();
        Record { version: 2, room_id: id(), room_name: "test".into(), protocol_version: PROTOCOL_VERSION,
            resume_token: id(), host, max_players: 4, format: GameFormat::Commander, official: true,
            password: None, allow_spectators: true, reconnect_timeout_s: 120, table_style: None,
            auto_start: false, matchmade_bracket: Some(3), matchmade_bot_fill: true,
            pool_max_players: Some(4), chat_session: None, game_id: id(), starting_life: 40, seats, decks,
            expires_at: now() + 120 }
    }
    fn state() -> ServerState {
        ServerState::new("fixture".into(), 4, None, crate::analytics::AnalyticsHandle::disabled(), None, None)
    }

    #[test]
    fn restores_only_frozen_authority_and_removes_it_before_terminal_mutation() {
        let scratch = Scratch::new();
        let record = fixture();
        {
            let store = Store::open(scratch.0.clone()).unwrap();
            store.write(&record).unwrap();
            // An incomplete temporary write from a crash is not a new record.
            fs::write(scratch.0.join(format!(".pending-{}", id())), b"{incomplete").unwrap();
            assert!(Store::open(scratch.0.clone()).is_err());
        }
        let relay = state().with_recovery_store(scratch.0.clone()).unwrap();
        let mut room = relay.rooms.get_mut(&record.room_id).unwrap();
        assert_eq!(room.host_player_id, record.host.player_id);
        assert_eq!(room.resume_token, record.resume_token);
        assert_eq!(room.matchmade_bracket, Some(3));
        assert_eq!(room.status, RoomStatus::InGame);
        assert!(room.all_disconnected());
        assert_eq!(room.players[1].seat_index, 2);
        let replay = room.replay.as_ref().unwrap();
        assert_eq!(replay.game_id, record.game_id);
        assert_eq!(replay.player_order, vec!["human", "bot"]);
        assert!(replay.last_state.is_none() && replay.pending_prompts.is_empty()
            && replay.queued_inputs.is_empty());
        assert_eq!(relay.session_by_username("human").unwrap().player_id, record.seats[0].owner.player_id);
        invalidate(&relay, &mut room).unwrap();
        assert!(room.recovery_until.is_none());
        drop(room);
        drop(relay);
        let restored = state().with_recovery_store(scratch.0.clone()).unwrap();
        assert!(restored.rooms.is_empty() && restored.players.is_empty());
    }

    #[test]
    fn account_reclaim_commits_replacement_device_and_rejects_foreign_role() {
        let scratch = Scratch::new();
        let record = fixture();
        { Store::open(scratch.0.clone()).unwrap().write(&record).unwrap(); }
        let relay = state().with_recovery_store(scratch.0.clone()).unwrap();
        let id = &record.seats[0].owner.player_id;
        let new_proof = [SessionIdentity::Account("account".into()), device('d')];
        assert!(before_reclaim(&relay, id, Some(&record.room_id), &[device('e')], false, false, false).is_err());
        assert!(before_reclaim(&relay, id, Some(&record.room_id), &new_proof, true, true, true).is_err());
        before_reclaim(&relay, id, Some(&record.room_id), &new_proof, true, false, true).unwrap();
        let persisted = relay.recovery.as_ref().unwrap().read(&record.room_id).unwrap();
        assert_eq!(persisted.seats[0].owner.reconnect_until, None);
        assert!(persisted.host.reconnect_until.is_some());
        drop(relay);
        let relay = state().with_recovery_store(scratch.0.clone()).unwrap();
        let restored = relay.session_by_username("human").unwrap();
        assert_eq!(restored.identity, new_proof);
        assert!(!crate::identity::same_owner(&restored.identity, &[device('b')]));
        assert!(crate::identity::same_owner(&restored.identity, &new_proof));
    }

    #[test]
    fn staggered_disconnects_and_repeated_restart_keep_distinct_deadlines() {
        let mut record = fixture();
        let at = now();
        record.expires_at = at + 240;
        let a = record.seats[0].owner.player_id.clone();
        let b = record.seats[1].owner.player_id.clone();
        assert!(record.disconnect_owner_at(&a, at + 100).unwrap());
        assert!(record.disconnect_owner_at(&b, at + 170).unwrap());
        assert!(!record.disconnect_owner_at(&b, at + 175).unwrap());
        assert!(record.reconnect_owner_at(&a, at + 180).unwrap());
        assert_eq!(record.seats[0].owner.reconnect_until, None);
        assert_eq!(record.seats[1].owner.reconnect_until, Some(at + 295));
        // A's old deadline (225) has passed, but B is still entitled to resume.
        assert_eq!(record.prepare_restore_at(at + 226), Some(true));
        assert_eq!(record.seats[1].owner.reconnect_until, Some(at + 295));
        assert_eq!(record.seats[0].owner.reconnect_until, Some(at + 351));
        assert_eq!(record.host.reconnect_until, Some(at + 351));
        assert_eq!(record.prepare_restore_at(at + 240), Some(false));
        assert_eq!(record.host.reconnect_until, Some(at + 351));
        assert_eq!(record.seats[0].owner.reconnect_until, Some(at + 351));
        assert!(record.reconnect_owner_at(&b, at + 295).is_err());
        assert_eq!(record.prepare_restore_at(at + 295), None);
    }


    #[test]
    fn restored_sessions_use_their_own_elapsed_reconnect_grace() {
        let mut record = fixture();
        let at = now();
        record.expires_at = at + 240;
        record.host.reconnect_until = Some(at + 125);
        record.seats[0].owner.reconnect_until = Some(at + 15);
        record.seats[1].owner.reconnect_until = Some(at + 80);
        let host_id = record.host.player_id.clone();
        let human_id = record.seats[0].owner.player_id.clone();
        let bot_id = record.seats[1].owner.player_id.clone();
        let relay = state();
        assert_eq!(record.prepare_restore_at(at), Some(false));
        record.restore(&relay, at).unwrap();
        let host_elapsed = relay.players.get(&host_id).unwrap().disconnected_at.unwrap().elapsed();
        let human_elapsed = relay.players.get(&human_id).unwrap().disconnected_at.unwrap().elapsed();
        let bot_elapsed = relay.players.get(&bot_id).unwrap().disconnected_at.unwrap().elapsed();
        assert!(host_elapsed < Duration::from_secs(5));
        assert!(human_elapsed >= Duration::from_secs(110));
        assert!(bot_elapsed >= Duration::from_secs(45));
        assert!(human_elapsed.saturating_sub(bot_elapsed) >= Duration::from_secs(60));
    }

    #[test]
    fn expired_records_do_not_extend_their_grace_after_restart() {
        let scratch = Scratch::new();
        let mut record = fixture();
        record.expires_at = now() - 1;
        { Store::open(scratch.0.clone()).unwrap().write(&record).unwrap(); }
        let relay = state().with_recovery_store(scratch.0.clone()).unwrap();
        assert!(relay.rooms.is_empty() && relay.players.is_empty());
        assert!(!scratch.0.join(format!("{}.json", record.room_id)).exists());
    }

    #[test]
    fn corrupt_or_insecure_final_record_fails_closed_instead_of_starting_empty() {
        let scratch = Scratch::new();
        let record = fixture();
        let path = scratch.0.join(format!("{}.json", record.room_id));
        { Store::open(scratch.0.clone()).unwrap().write(&record).unwrap(); }
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        assert!(state().with_recovery_store(scratch.0.clone()).is_err());
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        fs::write(&path, b"{corrupt").unwrap();
        assert!(state().with_recovery_store(scratch.0.clone()).is_err());
        fs::remove_file(&path).unwrap();
        symlink("/dev/null", &path).unwrap();
        assert!(state().with_recovery_store(scratch.0.clone()).is_err());
    }

    #[test]
    fn only_durable_authoritative_absence_is_a_terminal_reply() {
        use crate::lobby::resume_retained_room_sync;
        use crate::protocol::ResumeRoomRequest;
        use std::sync::Arc;
        let scratch = Scratch::new();
        let record = fixture();
        let spec = ResumeRoomRequest {
            room_id: record.room_id.clone(), resume_token: record.resume_token.clone(),
            room_name: record.room_name.clone(), max_players: record.max_players,
            format: record.format.clone(), hosted: true, allow_spectators: Some(true),
            engine: EngineKind::Forge, official_key: None, hosted_by: None, external_seats: None,
            password: None,
            reconnect_timeout_s: Some(120), table_style: None, draft_config: None,
            sealed_config: None, player_order: vec!["human".into(), "bot".into()],
            seat_indices: Some(vec![0, 2]), player_decks: record.decks.clone(),
            starting_life: record.starting_life, bot_players: vec!["bot".into()],
            game_id: record.game_id.clone(),
        };
        { Store::open(scratch.0.clone()).unwrap().write(&record).unwrap(); }
        let relay = Arc::new(state().with_recovery_store(scratch.0.clone()).unwrap());
        let host_id = &record.host.player_id;
        let human_id = &record.seats[0].owner.player_id;
        for id in [host_id, human_id] {
            relay.players.get_mut(id).unwrap().connected = true;
        }
        let mut wrong = spec.clone();
        wrong.resume_token = id();
        assert!(matches!(resume_retained_room_sync(&relay, host_id, wrong.clone()), Err(ServerError::InvalidResumeToken)));
        assert!(matches!(resume_retained_room_sync(&relay, human_id, spec.clone()), Err(ServerError::InvalidResumeToken)));
        assert!(resume_retained_room_sync(&relay, host_id, spec.clone()).is_ok());
        {
            let mut room = relay.rooms.get_mut(&record.room_id).unwrap();
            invalidate(&relay, &mut room).unwrap();
            room.remove_player(&record.seats[1].owner.player_id).unwrap();
        }
        // The journal still names the frozen original roster. A deliberate
        // departure revoked its cold authority, not the live host's session.
        assert!(matches!(resume_retained_room_sync(&relay, host_id, wrong.clone()), Err(ServerError::InvalidResumeToken)));
        let mut wrong_deck = spec.clone();
        wrong_deck.player_decks[0].deck_name = "wrong deck".into();
        assert!(matches!(resume_retained_room_sync(&relay, host_id, wrong_deck), Err(ServerError::InvalidResumeToken)));
        assert!(matches!(resume_retained_room_sync(&relay, host_id, spec.clone()), Err(ServerError::RetainedGameGone)));
        assert!(crate::lobby::resume_room_sync(&relay, host_id, spec.clone()).is_ok());
        {
            let mut room = relay.rooms.get_mut(&record.room_id).unwrap();
            room.status = RoomStatus::Lobby;
            room.replay = None;
        }
        assert!(matches!(resume_retained_room_sync(&relay, host_id, wrong), Err(ServerError::InvalidResumeToken)));
        assert!(matches!(resume_retained_room_sync(&relay, host_id, spec.clone()), Err(ServerError::RetainedGameGone)));
        // Explicit cold-host leave removes only its own room and all seat bindings.
        assert!(!crate::cleanup::remove_owned_hosted_room(&relay, &record.room_id, human_id).unwrap());
        assert!(crate::cleanup::remove_owned_hosted_room(&relay, &record.room_id, host_id).unwrap());
        assert!(relay.rooms.is_empty());
        assert!(relay.players.get(host_id).unwrap().room_id.is_none());
        assert!(matches!(resume_retained_room_sync(&relay, host_id, spec.clone()), Err(ServerError::RetainedGameGone)));
        let legacy = Arc::new(state());
        let mut host = record.host.restore(&record.room_id, Instant::now());
        host.connected = true;
        host.room_id = None;
        legacy.players.insert(host_id.clone(), host);
        assert!(matches!(resume_retained_room_sync(&legacy, host_id, spec), Err(ServerError::InvalidResumeToken)));
    }

    #[test]
    fn mismatched_roster_or_duplicate_identity_is_rejected() {
        let mut record = fixture();
        record.seats[1].seat_index = record.seats[0].seat_index;
        assert!(record.validate().is_err());
        record.seats[1].seat_index = 2;
        record.seats[1].owner.player_id = record.host.player_id.clone();
        assert!(record.validate().is_err());
    }
}
