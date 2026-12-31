#![cfg(unix)]
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::{SinkExt, StreamExt};
use manabrew_server::{analytics, connection::handle_connection, state::ServerState};
use serde_json::{json, Value};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

struct Directory(PathBuf);
impl Directory {
    fn new() -> Self {
        use std::os::unix::fs::DirBuilderExt;
        let path = std::env::temp_dir().join(format!("ranked-relay-{}", uuid::Uuid::new_v4()));
        for part in ["", "ranked", "recovery"] {
            std::fs::DirBuilder::new()
                .mode(0o700)
                .create(path.join(part))
                .unwrap();
        }
        Self(path)
    }
    fn record(&self) -> String {
        std::fs::read_to_string(self.0.join("ranked/ranked.jsonl")).unwrap()
    }
}
impl Drop for Directory {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Relay {
    state: Arc<ServerState>,
    listener: TcpListener,
    connections: Mutex<Vec<JoinHandle<()>>>,
}

impl Relay {
    async fn open(directory: &Path) -> Self {
        let state = Self::state()
            .with_recovery_store(directory.join("recovery"))
            .unwrap();
        Self::listen(state, directory).await
    }

    fn state() -> ServerState {
        ServerState::new(
            "test-key".into(),
            4,
            None,
            analytics::AnalyticsHandle::disabled(),
            None,
            None,
        )
    }

    async fn listen(mut state: ServerState, directory: &Path) -> Self {
        state.open_ranked_record(&directory.join("ranked")).unwrap();
        Self {
            state: Arc::new(state),
            listener: TcpListener::bind("127.0.0.1:0").await.unwrap(),
            connections: Mutex::default(),
        }
    }

    /// Stops like a killed process: no connection gets to say goodbye.
    async fn crash(self) {
        for connection in self.connections.into_inner().unwrap() {
            connection.abort();
            let _ = connection.await;
        }
        assert_eq!(Arc::strong_count(&self.state), 1);
    }

    async fn client(&self, name: &str, service: bool) -> Client {
        let address = self.listener.local_addr().unwrap();
        let (client, ()) = tokio::join!(connect_async(format!("ws://{address}")), async {
            let (stream, addr) = self.listener.accept().await.unwrap();
            let serve = handle_connection(stream, addr, self.state.clone());
            let connection = tokio::spawn(async move { drop(serve.await) });
            self.connections.lock().unwrap().push(connection);
        });
        let mut client = Client(client.unwrap().0);
        client
            .send(json!({
                "type": "Authenticate", "username": name, "password": "test-key", "service": service,
                "identity": {"device": format!("synthetic-device-secret-{name}")}
            }))
            .await;
        let auth = client.receive("AuthResult").await;
        assert_eq!(auth["success"], true);
        assert!(auth["features"]
            .as_array()
            .unwrap()
            .contains(&json!("ranked_games")));
        client
    }
}

struct Client(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Client {
    async fn send(&mut self, message: Value) {
        self.0
            .send(Message::Text(message.to_string()))
            .await
            .unwrap();
    }

    async fn receive(&mut self, kind: &str) -> Value {
        tokio::time::timeout(Duration::from_secs(5), async {
            while let Some(frame) = self.0.next().await {
                if let Message::Text(text) = frame.unwrap() {
                    let message: Value = serde_json::from_str(&text).unwrap();
                    if message["type"] == kind {
                        return message;
                    }
                }
            }
            panic!("socket closed before {kind}")
        })
        .await
        .unwrap_or_else(|_| panic!("no {kind}"))
    }

    async fn update(&mut self, matches: impl Fn(&Value) -> bool) -> Value {
        loop {
            let room = self.receive("RoomUpdate").await["room"].take();
            if matches(&room) {
                return room;
            }
        }
    }

    async fn record(&mut self) -> Value {
        self.send(json!({"type": "GetRankedRecord"})).await;
        self.receive("RankedRecord").await["record"].take()
    }

    async fn sit(&mut self, room: &str, name: &str, bot: bool) {
        self.send(json!({"type": "JoinRoom", "room_id": room, "as_bot": bot}))
            .await;
        self.send(json!({
            "type": "SetDeckSelection", "deck_name": format!("{name} deck"),
            "deck": serde_json::to_value(manabrew_server::protocol::Deck::default()).unwrap(),
            "commander_name": null
        }))
        .await;
        self.send(json!({"type": "SetReady", "ready": true})).await;
    }
}

fn all_ready(room: &Value, seats: usize) -> bool {
    let players = room["players"].as_array().unwrap();
    players.len() == seats
        && players
            .iter()
            .all(|p| p["ready"] == true && !p["selected_deck_name"].is_null())
}

struct Table {
    host: Client,
    alex: Client,
    dot: Client,
    bot: Client,
    room: String,
}

async fn table(relay: &Relay) -> Table {
    let mut host = relay.client("node", true).await;
    host.send(json!({
        "type": "CreateRoom", "room_name": "Ranked fixture", "max_players": 3,
        "format": "Commander", "protocol_version": manabrew_server::protocol::PROTOCOL_VERSION,
        "hosted": true, "engine": "Forge", "reconnect_timeout_s": 90
    }))
    .await;
    let created = host.receive("RoomCreated").await;
    let room = created["room"]["room_id"].as_str().unwrap().to_string();
    let mut alex = relay.client("alex", false).await;
    alex.sit(&room, "alex", false).await;
    // The slot constants depend on this order.
    alex.update(|room| all_ready(room, 1)).await;
    let mut bot = relay.client("bot", true).await;
    bot.sit(&room, "bot", true).await;
    let with_bot = alex.update(|room| all_ready(room, 2)).await;
    assert_eq!(
        with_bot["ranked"],
        json!({"enabled": true, "blocked": "tooFewPlayers"})
    );
    let mut dot = relay.client("dot", false).await;
    dot.sit(&room, "dot", false).await;
    let full = alex.update(|room| all_ready(room, 3)).await;
    assert_eq!(full["ranked"], json!({"enabled": true}));
    Table {
        host,
        alex,
        dot,
        bot,
        room,
    }
}

impl Table {
    async fn start(&mut self) -> String {
        self.alex.send(json!({"type": "StartGame"})).await;
        self.game_started().await
    }

    async fn game_started(&mut self) -> String {
        let started = self.host.receive("GameStarted").await;
        started["game_id"].as_str().unwrap().to_string()
    }

    async fn report(&mut self, game: &str, outcome: Value) {
        self.host
            .send(json!({"type": "ReportGameOutcome", "game_id": game, "outcome": outcome}))
            .await;
        // A frame of the same connection is only answered after the report.
        self.host.record().await;
    }
}

fn standing(record: &Value, name: &str) -> Value {
    let player = record["players"]
        .as_array()
        .unwrap()
        .iter()
        .find(|player| player["username"] == name)
        .unwrap();
    json!([
        player["wins"],
        player["losses"],
        player["your_wins"],
        player["your_losses"]
    ])
}

const ALEX: &str = "player-0";
const BOT: &str = "player-1";
const DOT: &str = "player-2";

fn won(slot: &str) -> Value {
    json!({"game_over": true, "winner_slot": slot, "turns": 9})
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_result_counts_once_across_repeats_a_rematch_and_a_relay_restart() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let first = table.start().await;
    assert!(table.alex.record().await["games"]
        .as_array()
        .unwrap()
        .is_empty());
    // The loser is gone before the end; the seats are those of the start.
    table.dot.send(json!({"type": "LeaveRoom"})).await;
    table.host.receive("PlayerLeft").await;
    table.report(&first, won(ALEX)).await;
    table.report(&first, won(ALEX)).await;
    table.report(&first, won(DOT)).await;
    let record = table.alex.record().await;
    assert_eq!(standing(&record, "alex"), json!([1, 0, 0, 0]));
    assert_eq!(standing(&record, "dot"), json!([0, 1, 1, 0]));
    assert_eq!(record["games"][0]["result"], "rated");
    assert!(
        !record.to_string().contains("Device"),
        "identities stay here"
    );
    relay.crash().await;

    let relay = Relay::open(&directory.0).await;
    let mut table = self::table(&relay).await;
    let second = table.start().await;
    let started = table.dot.update(|room| room["status"] == "InGame").await;
    relay.crash().await;

    let relay = Relay::open(&directory.0).await;
    let mut host = relay.client("node", true).await;
    let mut dot = relay.client("dot", false).await;
    let _alex = relay.client("alex", false).await;
    let info = relay
        .state
        .rooms
        .iter()
        .next()
        .expect("the running game is restored")
        .to_room_info();
    assert!(info.ranked.unwrap().enabled);
    assert_eq!(started["chat_session"], info.chat_session.unwrap());
    host.send(json!({"type": "ReportGameOutcome", "game_id": second, "outcome": won(DOT)}))
        .await;
    host.record().await;
    host.send(json!({"type": "FinishGame", "game_id": second}))
        .await;
    dot.update(|room| room["status"] == "Finished").await;
    let record = dot.record().await;
    assert_eq!(standing(&record, "dot"), json!([1, 1, 0, 0]));
    assert_eq!(standing(&record, "alex"), json!([1, 1, 1, 1]));
    assert_eq!(directory.record().lines().count(), 4);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_rematch_is_a_new_ranked_game() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let first = table.start().await;
    table.report(&first, won(ALEX)).await;
    table
        .host
        .send(json!({"type": "FinishGame", "game_id": first}))
        .await;
    table.dot.update(|room| room["status"] == "Finished").await;
    for client in [&mut table.alex, &mut table.dot] {
        client
            .send(json!({"type": "SetRematchIntent", "game_id": first, "intent": "Ready"}))
            .await;
    }
    let second = table.game_started().await;
    assert_ne!(first, second);
    table.report(&second, won(BOT)).await;
    let record = table.dot.record().await;
    assert_eq!(standing(&record, "alex"), json!([1, 0, 0, 1]));
    assert_eq!(record["games"][0]["result"], "botWon");
    assert_eq!(record["games"][1]["result"], "rated");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_unticked_game_leaves_no_trace_and_cannot_be_rated_later() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let set = |enabled: bool| json!({"type": "SetRanked", "enabled": enabled});
    table.dot.send(set(false)).await;
    assert_eq!(table.dot.receive("Error").await["code"], "not_host");
    table.alex.send(set(false)).await;
    let changed = table
        .dot
        .update(|room| room["ranked"]["enabled"] == false)
        .await;
    assert_eq!(
        changed["players"][2]["ready"], false,
        "the others agree again"
    );
    table
        .dot
        .send(json!({"type": "SetReady", "ready": true}))
        .await;
    table
        .alex
        .update(|room| room["players"][2]["ready"] == true)
        .await;
    let game = table.start().await;
    table.alex.send(set(true)).await;
    assert_eq!(
        table.alex.receive("Error").await["code"],
        "game_already_started"
    );
    table.report(&game, won(ALEX)).await;
    let record = table.alex.record().await;
    assert_eq!(record, json!({"players": [], "games": []}));
    assert_eq!(directory.record(), "");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn draws_crashes_and_abandoned_games_change_no_balance() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let game = table.start().await;
    table.report(&game, json!({"game_over": true})).await;
    let record = table.alex.record().await;
    assert_eq!(record["games"][0]["result"], "draw");
    table
        .host
        .send(json!({"type": "EndGame", "game_id": game}))
        .await;
    table.alex.receive("GameAborted").await;
    relay.crash().await;

    let relay = Relay::open(&directory.0).await;
    let mut table = self::table(&relay).await;
    let game = table.start().await;
    table
        .report(
            &game,
            json!({"game_over": true, "fatal_message": "engine died"}),
        )
        .await;
    for client in [&mut table.alex, &mut table.dot] {
        client.send(json!({"type": "LeaveRoom"})).await;
        client.record().await;
    }
    let record = table.dot.record().await;
    assert_eq!(record["games"][0]["result"], "aborted");
    assert_eq!(standing(&record, "alex"), json!([0, 0, 0, 0]));
    let reopened = relay.state.rooms.get(&table.room).unwrap().to_room_info();
    assert!(reopened.ranked.unwrap().enabled);
    let _ = table.bot.0.close(None).await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_room_resumed_without_its_recovery_record_cannot_report_a_result() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let game = table.start().await;
    let room = table.room.clone();
    relay.crash().await;

    let relay = Relay::listen(Relay::state(), &directory.0).await;
    let mut host = relay.client("node", true).await;
    host.send(json!({
        "type": "ResumeRoom", "room_id": room, "resume_token": "unknown", "room_name": "Ranked fixture",
        "max_players": 3, "format": "Commander", "hosted": true, "engine": "Forge",
        "player_order": ["dot", "bot", "alex"], "player_decks": [], "starting_life": 40,
        "bot_players": ["bot"], "game_id": game
    }))
    .await;
    assert!(host.receive("RoomResumed").await["room"]["ranked"].is_null());
    host.send(json!({"type": "ReportGameOutcome", "game_id": game, "outcome": won(ALEX)}))
        .await;
    let record = host.record().await;
    assert_eq!(record["games"], json!([]));
    assert_eq!(standing(&record, "alex"), json!([0, 0, 0, 0]));
    assert!(!directory.record().contains("finished"));
}

fn seat<'a>(room: &'a Value, name: &str) -> Option<&'a Value> {
    let players = room["players"].as_array().unwrap();
    players.iter().find(|player| player["username"] == name)
}

fn away(room: &Value, name: &str) -> bool {
    seat(room, name).is_some_and(|player| player["connected"] == false)
}

#[tokio::test]
async fn a_lobby_seat_survives_a_lost_socket_and_the_game_can_start_without_it() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let Table {
        mut host,
        alex,
        mut dot,
        bot: _bot,
        room,
    } = table(&relay).await;
    drop(alex);
    let held = dot.update(|room| away(room, "alex")).await;
    let alex = seat(&held, "alex").unwrap();
    assert_eq!(alex["ready"], true);
    assert_eq!(alex["selected_deck_name"], "alex deck");
    assert_eq!(held["format"], "Commander");
    assert_eq!(held["ranked"], json!({"enabled": true}));

    // The other player runs the table meanwhile.
    dot.send(json!({"type": "StartGame"})).await;
    host.receive("GameStarted").await;
    let mut records = std::fs::read_dir(directory.0.join("recovery")).unwrap();
    assert!(records.any(|file| file.unwrap().file_name().to_string_lossy().contains(&room)));

    let mut alex = relay.client("alex", false).await;
    let back = alex.update(|room| !away(room, "alex")).await;
    assert_eq!(back["status"], "InGame");
    alex.send(json!({"type": "RequestResync"})).await;
    alex.receive("GameStarted").await;
}

#[tokio::test]
async fn a_player_missing_since_the_game_keeps_five_minutes_and_the_bot_stays() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let game = table.start().await;
    relay.state.rooms.get_mut(&table.room).unwrap().reconnect_timeout_s = 86_400;
    drop(table.dot);
    drop(table.bot);
    table
        .alex
        .update(|room| away(room, "dot") && away(room, "bot"))
        .await;
    for mut player in relay.state.players.iter_mut() {
        if player.username == "dot" || player.username == "bot" {
            player.disconnected_at = Instant::now().checked_sub(Duration::from_secs(600));
        }
    }
    let result = json!({"type": "ReportGameOutcome", "game_id": game, "outcome": won(ALEX)});
    table.host.send(result).await;
    table.host.send(json!({"type": "FinishGame", "game_id": game})).await;
    let finished = table.alex.update(|room| room["status"] == "Finished").await;
    assert_eq!(finished["status"], "Finished");
    assert_eq!(finished["rematch"]["cancelled"], false);
    assert!(seat(&finished, "dot").is_some(), "absence before the end does not spend the post-finish hold");
    assert!(seat(&finished, "bot").is_some(), "an absent bot is not forfeited at the finish");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn each_game_has_its_own_table_conversation() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let say = |text: &str| json!({"type": "SendChat", "scope": "Room", "text": text});
    let session = |value: &Value, key: &str| value[key].as_str().unwrap().to_string();

    table.alex.send(say("before the start")).await;
    let lobby = session(&table.dot.receive("ChatMessage").await, "session");
    let first = table.start().await;
    let running = table.dot.update(|room| room["status"] == "InGame").await;
    assert_eq!(session(&running, "chat_session"), lobby, "table talk before a game belongs to it");
    table.dot.send(say("in the first game")).await;
    assert_eq!(session(&table.alex.receive("ChatMessage").await, "session"), lobby);
    assert_eq!(session(&table.alex.receive("ChatMessage").await, "session"), lobby);

    let mut again = relay.client("dot", false).await;
    let back = again.update(|room| room["status"] == "InGame").await;
    assert_eq!(session(&back, "chat_session"), lobby, "a reconnect stays in the conversation");
    let history = loop {
        let history = again.receive("ChatHistory").await;
        if history["scope"] == "Room" {
            break history;
        }
    };
    let lines = history["messages"].as_array().unwrap();
    assert_eq!(lines.len(), 2);
    assert!(lines.iter().all(|line| line["session"] == lobby.as_str()));

    table.dot = again;
    table.report(&first, won(ALEX)).await;
    table.host.send(json!({"type": "FinishGame", "game_id": first})).await;
    let finished = table.dot.update(|room| room["status"] == "Finished").await;
    assert_eq!(session(&finished, "chat_session"), lobby, "the talk after a game belongs to it");
    for client in [&mut table.alex, &mut table.dot] {
        client
            .send(json!({"type": "SetRematchIntent", "game_id": first, "intent": "Ready"}))
            .await;
    }
    table.game_started().await;
    let rematch = table.dot.update(|room| room["status"] == "InGame").await;
    let second = session(&rematch, "chat_session");
    assert_ne!(second, lobby);
    tokio::time::sleep(Duration::from_millis(500)).await; // the relay's own chat limit
    table.alex.send(say("in the rematch")).await;
    assert_eq!(session(&table.dot.receive("ChatMessage").await, "session"), second);

    for client in [&mut table.alex, &mut table.dot] {
        client.send(json!({"type": "LeaveRoom"})).await;
    }
    let free = table
        .host
        .update(|room| room["players"].as_array().unwrap().iter().all(|p| p["is_bot"] == true))
        .await;
    assert_ne!(session(&free, "chat_session"), second, "new players start a new conversation");
}

#[tokio::test]
async fn a_bot_keeps_its_seat_and_shows_every_player_its_last_deck() {
    let directory = Directory::new();
    let relay = Relay::open(&directory.0).await;
    let mut table = table(&relay).await;
    let shows = |room: &Value, deck: &str| {
        let players = room["players"].as_array().unwrap();
        let bot = players.iter().position(|player| player["is_bot"] == true).unwrap();
        bot == 1 && players[bot]["username"] == "bot" && players[bot]["selected_deck_name"] == deck
    };
    for deck in ["Trazyn", "Talrand", "Miirym"] {
        table
            .bot
            .send(json!({
                "type": "SetDeckSelection", "deck_name": deck,
                "deck": serde_json::to_value(manabrew_server::protocol::Deck::default()).unwrap(),
                "commander_name": deck
            }))
            .await;
        table.alex.update(|room| shows(room, deck)).await;
        table.dot.update(|room| shows(room, deck)).await;
    }
    let mut again = relay.client("dot", false).await;
    again.update(|room| shows(room, "Miirym")).await;
    table.bot.send(json!({"type": "SetReady", "ready": true})).await;
    table.alex.update(|room| all_ready(room, 3)).await;
    table.alex.send(json!({"type": "StartGame"})).await;
    let started = table.host.receive("GameStarted").await;
    let decks = started["player_decks"].as_array().unwrap();
    assert!(decks.iter().any(|seat| seat["username"] == "bot" && seat["deck_name"] == "Miirym"), "{decks:?}");
}
