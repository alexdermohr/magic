//! Durable win/loss record of ranked games: one append-only file of start and
//! result entries. Standings are derived from it, so a result counts once
//! however often it is reported. A start without a result was never decided.
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::ServerError;
use crate::identity::SessionIdentity;
use crate::protocol::{
    GameFormat, RankedBlock, RankedGame, RankedPlayer, RankedRecord, RankedResult, RankedSeat,
};
use crate::recovery::ordinary_hosted_forge;
use crate::room::Room;
use crate::state::ServerState;

const FILE_NAME: &str = "ranked.jsonl";
const MAX_FILE_BYTES: u64 = 256 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 120;
const HISTORY_GAMES: usize = 50;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Seat {
    username: String,
    deck_name: String,
    /// Empty for an engine bot, which is never rated.
    identity: Vec<SessionIdentity>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
enum Entry {
    Started {
        game_id: String,
        at: i64,
        format: GameFormat,
        seats: Vec<Seat>,
    },
    Finished {
        game_id: String,
        at: i64,
        /// Index into the seats of the start entry, `None` for a draw.
        winner: Option<usize>,
        turns: Option<u32>,
    },
}

struct Game {
    id: String,
    started_at: i64,
    format: GameFormat,
    seats: Vec<Seat>,
    result: Option<Outcome>,
}

struct Outcome {
    at: i64,
    winner: Option<usize>,
    turns: Option<u32>,
}

#[derive(Default)]
struct Games {
    list: Vec<Game>,
    by_id: HashMap<String, usize>,
}

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

impl Games {
    fn check(&self, entry: &Entry) -> io::Result<()> {
        match entry {
            Entry::Started { game_id, seats, .. } => {
                if self.by_id.contains_key(game_id) {
                    return Err(invalid("ranked game started twice"));
                }
                if block(seats).is_some() {
                    return Err(invalid("ranked game without two distinct players"));
                }
            }
            Entry::Finished {
                game_id, winner, ..
            } => {
                let game = self
                    .by_id
                    .get(game_id)
                    .map(|index| &self.list[*index])
                    .ok_or_else(|| invalid("result of an unknown ranked game"))?;
                if game.result.is_some() {
                    return Err(invalid("second result of a ranked game"));
                }
                if winner.is_some_and(|winner| winner >= game.seats.len()) {
                    return Err(invalid("winner outside the ranked game"));
                }
            }
        }
        Ok(())
    }

    fn apply(&mut self, entry: Entry) {
        match entry {
            Entry::Started {
                game_id,
                at,
                format,
                seats,
            } => {
                self.by_id.insert(game_id.clone(), self.list.len());
                self.list.push(Game {
                    id: game_id,
                    started_at: at,
                    format,
                    seats,
                    result: None,
                });
            }
            Entry::Finished {
                game_id,
                at,
                winner,
                turns,
            } => {
                if let Some(index) = self.by_id.get(&game_id) {
                    self.list[*index].result = Some(Outcome { at, winner, turns });
                }
            }
        }
    }
}

fn block(seats: &[Seat]) -> Option<RankedBlock> {
    let players = seats.iter().filter(|seat| !seat.identity.is_empty());
    let mut seen = HashSet::new();
    let mut count = 0;
    for seat in players {
        count += 1;
        if !seat.identity.iter().all(|identity| seen.insert(identity)) {
            return Some(RankedBlock::SharedIdentity);
        }
    }
    (count < 2).then_some(RankedBlock::TooFewPlayers)
}

pub struct Ledger {
    file: File,
    len: u64,
    games: Games,
}

impl Ledger {
    pub(crate) fn open(root: &Path) -> io::Result<Self> {
        if !root.is_absolute() || !fs::symlink_metadata(root)?.is_dir() {
            return Err(invalid("ranked directory is not an absolute directory"));
        }
        let mut options = OpenOptions::new();
        options.read(true).append(true).create(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(root.join(FILE_NAME))?;
        #[cfg(unix)]
        if !fs4::fs_std::FileExt::try_lock_exclusive(&file)? {
            return Err(io::Error::new(
                io::ErrorKind::AlreadyExists,
                "ranked record already owned",
            ));
        }
        #[cfg(unix)]
        File::open(root)?.sync_all()?;
        if file.metadata()?.len() > MAX_FILE_BYTES {
            return Err(invalid("ranked record too large"));
        }
        let mut data = Vec::new();
        file.read_to_end(&mut data)?;
        // An entry counts once its line is complete. A torn last line was never acknowledged.
        let len = data
            .iter()
            .rposition(|byte| *byte == b'\n')
            .map_or(0, |end| end + 1);
        let mut games = Games::default();
        for line in data[..len].split(|byte| *byte == b'\n') {
            if line.is_empty() {
                continue;
            }
            let entry = serde_json::from_slice(line).map_err(io::Error::from)?;
            games.check(&entry)?;
            games.apply(entry);
        }
        if len < data.len() {
            tracing::warn!(bytes = data.len() - len, "[ranked] dropped a torn entry");
            file.set_len(len as u64)?;
            file.sync_all()?;
        }
        Ok(Self {
            file,
            len: len as u64,
            games,
        })
    }

    fn append(&mut self, entry: Entry) -> io::Result<()> {
        self.games.check(&entry)?;
        let mut line = serde_json::to_vec(&entry)?;
        line.push(b'\n');
        // Also removes what an earlier failed write may have left behind.
        self.file.set_len(self.len)?;
        self.file.write_all(&line)?;
        self.file.sync_data()?;
        self.len += line.len() as u64;
        self.games.apply(entry);
        Ok(())
    }

    /// Whether this is a ranked game that still waits for its result.
    fn is_open(&self, game_id: &str) -> bool {
        self.games
            .by_id
            .get(game_id)
            .is_some_and(|index| self.games.list[*index].result.is_none())
    }

    fn record(&self, viewer: &[SessionIdentity], running: &HashSet<String>) -> RankedRecord {
        let people = People::of(&self.games.list);
        let you = viewer
            .iter()
            .find_map(|identity| people.by_identity.get(identity).copied());
        let mut standings: BTreeMap<usize, RankedPlayer> = BTreeMap::new();
        let mut games = Vec::new();
        for game in &self.games.list {
            let persons: Vec<Option<usize>> =
                game.seats.iter().map(|seat| people.person(seat)).collect();
            let winner = game.result.as_ref().and_then(|outcome| outcome.winner);
            let same_player = persons.iter().flatten().collect::<HashSet<_>>().len() < 2;
            let winning_person = winner
                .and_then(|seat| persons[seat])
                .filter(|_| !same_player);
            let mut scored = HashSet::new();
            for (seat, person) in game.seats.iter().zip(&persons) {
                let Some(person) = person else { continue };
                let entry = standings.entry(*person).or_insert_with(|| RankedPlayer {
                    id: person.to_string(),
                    username: String::new(),
                    wins: 0,
                    losses: 0,
                    your_wins: 0,
                    your_losses: 0,
                });
                entry.username.clone_from(&seat.username);
                let Some(winning_person) = winning_person else {
                    continue;
                };
                if !scored.insert(*person) {
                    continue;
                }
                if winning_person == *person {
                    entry.wins += 1;
                } else {
                    entry.losses += 1;
                }
                if you.is_some_and(|you| you != *person && persons.contains(&Some(you))) {
                    if you == Some(winning_person) {
                        entry.your_wins += 1;
                    } else if winning_person == *person {
                        entry.your_losses += 1;
                    }
                }
            }
            let result = match &game.result {
                None if running.contains(&game.id) => continue,
                None => RankedResult::Aborted,
                Some(Outcome { winner: None, .. }) => RankedResult::Draw,
                Some(_) if same_player => RankedResult::SamePlayer,
                Some(_) if winning_person.is_none() => RankedResult::BotWon,
                Some(_) => RankedResult::Rated,
            };
            games.push(RankedGame {
                game_id: game.id.clone(),
                started_at: game.started_at,
                ended_at: game.result.as_ref().map(|outcome| outcome.at),
                turns: game.result.as_ref().and_then(|outcome| outcome.turns),
                format: game.format.clone(),
                result,
                seats: game
                    .seats
                    .iter()
                    .enumerate()
                    .map(|(index, seat)| RankedSeat {
                        username: seat.username.clone(),
                        deck_name: seat.deck_name.clone(),
                        player: persons[index].map(|person| person.to_string()),
                        won: winner == Some(index),
                    })
                    .collect(),
            });
        }
        let mut players: Vec<RankedPlayer> = standings.into_values().collect();
        players.sort_by(|a, b| (b.wins, a.losses).cmp(&(a.wins, b.losses)));
        games.reverse();
        games.truncate(HISTORY_GAMES);
        RankedRecord {
            you: you.map(|person| person.to_string()),
            players,
            games,
        }
    }
}

/// Seats that share an account or a device belong to one person. The person's
/// number is their first appearance; the identities themselves are never sent.
struct People<'a> {
    by_identity: HashMap<&'a SessionIdentity, usize>,
}

impl<'a> People<'a> {
    fn of(games: &'a [Game]) -> Self {
        let mut by_identity: HashMap<&SessionIdentity, usize> = HashMap::new();
        let mut next = 1;
        for seat in games.iter().flat_map(|game| &game.seats) {
            if seat.identity.is_empty() {
                continue;
            }
            let known: HashSet<usize> = seat
                .identity
                .iter()
                .filter_map(|identity| by_identity.get(identity).copied())
                .collect();
            let person = known.iter().copied().min().unwrap_or(next);
            if known.len() > 1 {
                for other in by_identity.values_mut() {
                    if known.contains(other) {
                        *other = person;
                    }
                }
            }
            for identity in &seat.identity {
                by_identity.insert(identity, person);
            }
            next += 1;
        }
        Self { by_identity }
    }

    fn person(&self, seat: &Seat) -> Option<usize> {
        self.by_identity.get(seat.identity.first()?).copied()
    }
}

fn storage_error(error: io::Error) -> ServerError {
    tracing::error!(%error, "[ranked] record could not be written");
    ServerError::RankedUnavailable
}

fn short(name: &str) -> String {
    name.chars().take(MAX_NAME_CHARS).collect()
}

/// Fixes whether this game is ranked. Runs under the room guard, before the start is published.
pub(crate) fn start(
    state: &ServerState,
    room: &mut Room,
    game_id: &str,
) -> Result<(), ServerError> {
    let Some(info) = &mut room.ranked else {
        return Ok(());
    };
    info.blocked = None;
    let Some(ledger) = state.ranked.as_ref().filter(|_| info.enabled) else {
        return Ok(());
    };
    let mut seats = Vec::new();
    let mut unidentified = !room.external_seats.is_empty();
    for slot in &room.players {
        let identity = if slot.is_bot {
            Vec::new()
        } else {
            state
                .players
                .get(&slot.player_id)
                .map(|player| player.identity.clone())
                .unwrap_or_default()
        };
        unidentified |= !slot.is_bot && identity.is_empty();
        seats.push(Seat {
            username: slot.username.clone(),
            deck_name: short(slot.selected_deck_name.as_deref().unwrap_or_default()),
            identity,
        });
    }
    let blocked = if unidentified {
        Some(RankedBlock::UnidentifiedPlayer)
    } else {
        block(&seats)
    };
    if blocked.is_some() {
        info.blocked = blocked;
        return Ok(());
    }
    lock(ledger)
        .append(Entry::Started {
            game_id: game_id.to_string(),
            at: chrono::Utc::now().timestamp(),
            format: room.format.clone(),
            seats,
        })
        .map_err(storage_error)
}

/// Stores the engine's result. Later reports of the same game change nothing.
pub(crate) fn finish(
    state: &ServerState,
    room: &Room,
    game_id: &str,
    outcome: &crate::protocol::GameOutcomeReport,
) -> Result<(), ServerError> {
    let Some(ledger) = &state.ranked else {
        return Ok(());
    };
    if !outcome.game_over || outcome.fatal_message.is_some() {
        return Ok(());
    }
    // A room resumed on trust has no ranked status, and its seat order is not proven.
    if !room.ranked.as_ref().is_some_and(|ranked| ranked.enabled) {
        return Ok(());
    }
    let mut ledger = lock(ledger);
    if !ledger.is_open(game_id) {
        return Ok(());
    }
    let winner = match &outcome.winner_slot {
        None => None,
        Some(slot) => {
            let seat = room
                .replay
                .as_ref()
                .and_then(|replay| replay.seat_index(slot));
            if seat.is_none() {
                tracing::error!(slot, "[ranked] result names an unknown seat");
                return Ok(());
            }
            seat
        }
    };
    ledger
        .append(Entry::Finished {
            game_id: game_id.to_string(),
            at: chrono::Utc::now().timestamp(),
            winner,
            turns: outcome.turns,
        })
        .map_err(storage_error)
}

pub(crate) fn record(state: &ServerState, player_id: &str) -> Option<RankedRecord> {
    let ledger = state.ranked.as_ref()?;
    let viewer = state
        .players
        .get(player_id)
        .map(|player| player.identity.clone())
        .unwrap_or_default();
    // Room guards come before the ledger everywhere, so release them first.
    let running = state
        .rooms
        .iter()
        .filter_map(|room| room.replay.as_ref().map(|replay| replay.game_id.clone()))
        .collect();
    let record = lock(ledger).record(&viewer, &running);
    Some(record)
}

/// Rooms brought back by the relay's own recovery keep the status their game started with.
pub(crate) fn adopt_restored_rooms(state: &ServerState, ledger: &Ledger) {
    for mut room in state.rooms.iter_mut() {
        if ordinary_hosted_forge(&room) {
            room.ranked = Some(crate::protocol::RankedInfo {
                enabled: room
                    .replay
                    .as_ref()
                    .is_some_and(|replay| ledger.is_open(&replay.game_id)),
                blocked: None,
            });
        }
    }
}

fn lock(ledger: &std::sync::Mutex<Ledger>) -> std::sync::MutexGuard<'_, Ledger> {
    ledger
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Scratch(PathBuf);
    impl Scratch {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("relay-ranked-{}", uuid::Uuid::new_v4()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn device(name: &str) -> SessionIdentity {
        SessionIdentity::Device(name.into())
    }

    fn seat(name: &str, identity: &[SessionIdentity]) -> Seat {
        Seat {
            username: name.into(),
            deck_name: format!("{name} deck"),
            identity: identity.to_vec(),
        }
    }

    fn started(id: &str, seats: &[Seat]) -> Entry {
        Entry::Started {
            game_id: id.into(),
            at: 1,
            format: GameFormat::Commander,
            seats: seats.to_vec(),
        }
    }

    fn finished(id: &str, winner: Option<usize>) -> Entry {
        Entry::Finished {
            game_id: id.into(),
            at: 2,
            winner,
            turns: Some(7),
        }
    }

    fn standing(record: &RankedRecord, name: &str) -> (u32, u32, u32, u32) {
        let player = record.players.iter().find(|p| p.username == name).unwrap();
        (
            player.wins,
            player.losses,
            player.your_wins,
            player.your_losses,
        )
    }

    #[test]
    fn counts_players_and_never_engine_bots() {
        let scratch = Scratch::new();
        let mut ledger = Ledger::open(&scratch.0).unwrap();
        let table = [
            seat("bot", &[]),
            seat("alex", &[device("a")]),
            seat("dot", &[device("d")]),
            seat("cleo", &[device("c")]),
        ];
        for (id, result) in [
            ("alex wins", Some(Some(1))),
            ("cleo wins", Some(Some(3))),
            ("bot wins", Some(Some(0))),
            ("draw", Some(None)),
            ("abandoned", None),
            ("running", None),
        ] {
            ledger.append(started(id, &table)).unwrap();
            if let Some(winner) = result {
                ledger.append(finished(id, winner)).unwrap();
            }
        }
        drop(ledger);

        let ledger = Ledger::open(&scratch.0).unwrap();
        let record = ledger.record(&[device("a")], &HashSet::from(["running".to_string()]));
        assert_eq!(standing(&record, "alex"), (1, 1, 0, 0));
        assert_eq!(standing(&record, "dot"), (0, 2, 1, 0));
        assert_eq!(standing(&record, "cleo"), (1, 1, 1, 1));
        assert_eq!(record.players.len(), 3);
        let results: Vec<_> = record
            .games
            .iter()
            .map(|game| (game.game_id.as_str(), game.result))
            .collect();
        assert_eq!(
            results,
            [
                ("abandoned", RankedResult::Aborted),
                ("draw", RankedResult::Draw),
                ("bot wins", RankedResult::BotWon),
                ("cleo wins", RankedResult::Rated),
                ("alex wins", RankedResult::Rated),
            ]
        );
        assert!(record.games[0].seats[0].player.is_none());
    }

    #[test]
    fn follows_a_player_across_names_and_linked_devices() {
        let scratch = Scratch::new();
        let mut ledger = Ledger::open(&scratch.0).unwrap();
        let account = SessionIdentity::Account("account".into());
        let dot = seat("dot", &[device("d")]);
        for (id, alex) in [
            ("1", seat("alex", &[device("tablet")])),
            ("2", seat("alex", &[account.clone(), device("phone")])),
            ("3", seat("Alex new", &[account, device("tablet")])),
        ] {
            ledger.append(started(id, &[alex, dot.clone()])).unwrap();
            ledger.append(finished(id, Some(0))).unwrap();
        }
        let record = ledger.record(&[device("phone")], &HashSet::new());
        assert_eq!(record.players.len(), 2);
        assert_eq!(standing(&record, "Alex new"), (3, 0, 0, 0));
        assert_eq!(standing(&record, "dot"), (0, 3, 3, 0));
        assert_eq!(record.you.as_deref(), Some("1"));
    }

    #[test]
    fn scores_a_person_once_when_their_devices_are_linked_later() {
        let scratch = Scratch::new();
        let mut ledger = Ledger::open(&scratch.0).unwrap();
        let account = SessionIdentity::Account("account".into());
        let tablet = seat("tablet", &[device("t")]);
        let phone = seat("phone", &[device("p")]);
        let dot = seat("dot", &[device("d")]);
        for (id, seats, winner) in [
            ("self", vec![tablet.clone(), phone.clone()], 0),
            ("three", vec![tablet, phone, dot.clone()], 0),
            (
                "lost",
                vec![
                    seat("tablet", &[device("t")]),
                    seat("phone", &[device("p")]),
                    dot.clone(),
                ],
                2,
            ),
        ] {
            ledger.append(started(id, &seats)).unwrap();
            ledger.append(finished(id, Some(winner))).unwrap();
        }
        for (id, own) in [("link tablet", "t"), ("link phone", "p")] {
            let alex = seat("alex", &[account.clone(), device(own)]);
            ledger.append(started(id, &[alex, dot.clone()])).unwrap();
        }
        let record = ledger.record(&[account], &HashSet::new());
        assert_eq!(record.players.len(), 2);
        assert_eq!(standing(&record, "alex"), (1, 1, 0, 0));
        assert_eq!(standing(&record, "dot"), (1, 1, 1, 1));
        assert_eq!(
            record.games.last().unwrap().result,
            RankedResult::SamePlayer
        );
    }

    #[test]
    fn needs_two_different_players() {
        let bot = seat("bot", &[]);
        let alex = seat("alex", &[device("a")]);
        let tab = seat("second tab", &[device("a")]);
        assert_eq!(
            block(&[alex.clone(), bot]),
            Some(RankedBlock::TooFewPlayers)
        );
        assert_eq!(block(&[alex, tab]), Some(RankedBlock::SharedIdentity));
    }

    #[test]
    fn drops_a_torn_entry_and_refuses_a_damaged_or_contradictory_record() {
        let scratch = Scratch::new();
        let path = scratch.0.join(FILE_NAME);
        let table = [seat("a", &[device("a")]), seat("b", &[device("b")])];
        let mut ledger = Ledger::open(&scratch.0).unwrap();
        ledger.append(started("game", &table)).unwrap();
        assert!(ledger.append(started("game", &table)).is_err());
        assert!(ledger.append(finished("other", Some(0))).is_err());
        assert!(ledger.append(finished("game", Some(2))).is_err());
        assert!(
            Ledger::open(&scratch.0).is_err(),
            "a second owner is refused"
        );
        drop(ledger);
        let intact = fs::read(&path).unwrap();

        let mut torn = intact.clone();
        torn.extend(b"{\"type\":\"finished\",\"game_id\":\"game\"");
        fs::write(&path, &torn).unwrap();
        let mut ledger = Ledger::open(&scratch.0).unwrap();
        assert!(ledger.is_open("game"));
        assert_eq!(fs::read(&path).unwrap(), intact);
        ledger.append(finished("game", Some(1))).unwrap();
        assert!(!ledger.is_open("game"));
        assert!(ledger.append(finished("game", Some(0))).is_err());
        drop(ledger);

        let mut damaged = b"garbage\n".to_vec();
        damaged.extend(&intact);
        fs::write(&path, &damaged).unwrap();
        assert!(Ledger::open(&scratch.0).is_err());
        assert_eq!(fs::read(&path).unwrap(), damaged, "left as it was");
    }
}
