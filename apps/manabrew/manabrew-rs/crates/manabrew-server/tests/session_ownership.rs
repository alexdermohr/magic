use std::sync::Arc;
use std::time::Duration;

use aws_lc_rs::signature::{Ed25519KeyPair, KeyPair};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;

use futures_util::{SinkExt, StreamExt};
use manabrew_server::{
    analytics, connection::handle_connection, error::ServerError, state::ServerState,
};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type TestSocket = WebSocketStream<MaybeTlsStream<TcpStream>>;

async fn test_client(
    listener: &TcpListener,
    state: Arc<ServerState>,
) -> (TestSocket, JoinHandle<Result<(), ServerError>>) {
    let address = listener.local_addr().unwrap();
    let connect = connect_async(format!("ws://{address}"));
    let (client, accepted) = tokio::join!(connect, async {
        let (stream, addr) = listener.accept().await.unwrap();
        tokio::spawn(handle_connection(stream, addr, state))
    });
    (client.unwrap().0, accepted)
}

async fn send(socket: &mut TestSocket, message: serde_json::Value) {
    socket
        .send(Message::Text(message.to_string()))
        .await
        .unwrap();
}

async fn receive(socket: &mut TestSocket, kind: &str) -> serde_json::Value {
    tokio::time::timeout(Duration::from_secs(5), async {
        while let Some(frame) = socket.next().await {
            let frame = frame.unwrap();
            if let Message::Text(text) = frame {
                let msg: serde_json::Value = serde_json::from_str(&text).unwrap();
                if msg["type"] == kind {
                    return msg;
                }
            }
        }
        panic!("socket closed before {kind}")
    })
    .await
    .expect("test message deadline")
}

async fn authenticate_test_client(socket: &mut TestSocket) -> serde_json::Value {
    send(
        socket,
        serde_json::json!({
            "type": "Authenticate",
            "username": "session-fence-test",
            "password": "test-key",
            "identity": {"device": "synthetic-session-fence-test-device"}
        }),
    )
    .await;
    let auth = receive(socket, "AuthResult").await;
    assert_eq!(auth["success"], true);
    auth
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn concurrent_owner_authentications_share_one_session() {
    let state = Arc::new(ServerState::new(
        "test-key".into(),
        4,
        None,
        analytics::AnalyticsHandle::disabled(),
        None,
        None,
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut first, first_task) = test_client(&listener, state.clone()).await;
    let (mut second, second_task) = test_client(&listener, state.clone()).await;
    let (a, b) = tokio::join!(
        authenticate_test_client(&mut first),
        authenticate_test_client(&mut second)
    );
    assert_eq!(a["player_id"], b["player_id"]);
    assert_ne!(a["reconnected"], b["reconnected"]);
    assert_eq!(state.players.len(), 1);
    let id = a["player_id"].as_str().unwrap();
    assert_eq!(state.players.get(id).unwrap().generation, 1);
    let (current, displaced) = if a["reconnected"] == true {
        (&mut first, &mut second)
    } else {
        (&mut second, &mut first)
    };
    let _ = displaced.close(None).await;
    send(current, serde_json::json!({"type": "ListRooms"})).await;
    receive(current, "RoomList").await;
    assert!(state.players.get(id).unwrap().connected);
    let _ = current.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        first_task.await.unwrap().unwrap();
        second_task.await.unwrap().unwrap();
    })
    .await
    .expect("test connections must settle");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn displaced_socket_cannot_leave_reclaimed_room() {
    let state = Arc::new(ServerState::new(
        "test-key".into(),
        4,
        None,
        analytics::AnalyticsHandle::disabled(),
        None,
        None,
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut old, old_task) = test_client(&listener, state.clone()).await;
    let first = authenticate_test_client(&mut old).await;
    send(
        &mut old,
        serde_json::json!({
            "type": "CreateRoom", "room_name": "Session fence test",
            "max_players": 2, "format": "Commander",
            "protocol_version": manabrew_server::protocol::PROTOCOL_VERSION, "engine": "Manabrew"
        }),
    )
    .await;
    let room = receive(&mut old, "RoomCreated").await;
    let room_id = room["room_id"].as_str().unwrap().to_owned();
    let player_id = first["player_id"].as_str().unwrap().to_owned();
    let (mut automatic, automatic_task) = test_client(&listener, state.clone()).await;
    send(
        &mut automatic,
        serde_json::json!({
            "type": "Authenticate", "username": "session-fence-test", "password": "test-key",
            "identity": {"device": "synthetic-session-fence-test-device"}, "resume_only": true
        }),
    )
    .await;
    assert_eq!(receive(&mut automatic, "AuthResult").await["success"], false);
    let _ = automatic.close(None).await;
    let _ = automatic_task.await.unwrap();
    send(&mut old, serde_json::json!({"type": "Ping"})).await;
    receive(&mut old, "Pong").await;
    let (mut current, current_task) = test_client(&listener, state.clone()).await;
    let second = authenticate_test_client(&mut current).await;
    assert_eq!(first["player_id"], second["player_id"]);
    assert_eq!(second["reconnected"], true);
    let update = receive(&mut current, "RoomUpdate").await;
    assert_eq!(update["room"]["room_id"], room_id);
    // The displaced browser has not yet read its sign-out notice.
    // An ordinary queued leave must not remove the replacement's seat.
    let _ = old
        .send(Message::Text(r#"{"type":"LeaveRoom"}"#.into()))
        .await;
    let _ = old.close(None).await;
    // The two old frames are ordered on the same connection. Observe
    // completion before checking membership rather than sleeping.
    tokio::time::timeout(Duration::from_secs(5), old_task)
        .await
        .expect("old connection must settle")
        .unwrap()
        .unwrap();
    assert!(
        state.rooms.contains_key(&room_id),
        "displaced socket removed replacement room"
    );
    {
        let owner = state.players.get(&player_id).unwrap();
        assert!(owner.connected);
        assert_eq!(owner.room_id.as_deref(), Some(room_id.as_str()));
        assert_eq!(owner.generation, 1);
    }

    send(&mut current, serde_json::json!({"type": "LeaveRoom"})).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        while state.rooms.contains_key(&room_id) {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("current owner must be able to leave");
    let _ = current.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), current_task)
        .await
        .expect("current connection must settle")
        .unwrap()
        .unwrap();
}

async fn signed_identity_fixture() -> (Arc<ServerState>, Ed25519KeyPair, JoinHandle<()>) {
    let document = Ed25519KeyPair::generate_pkcs8(&aws_lc_rs::rand::SystemRandom::new()).unwrap();
    let signer = Ed25519KeyPair::from_pkcs8(document.as_ref()).unwrap();
    let keys = serde_json::json!({
        "keys": [{
            "kid": "test-key",
            "kty": "OKP",
            "crv": "Ed25519",
            "x": URL_SAFE_NO_PAD.encode(signer.public_key().as_ref())
        }]
    });
    let jwks = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/jwks", jwks.local_addr().unwrap());
    let app = axum::Router::new().route(
        "/jwks",
        axum::routing::get(move || {
            let keys = keys.clone();
            async move { axum::Json(keys) }
        }),
    );
    let jwks_task = tokio::spawn(async move {
        axum::serve(jwks, app).await.unwrap();
    });
    let state = Arc::new(ServerState::new(
        "test-key".into(),
        4,
        None,
        analytics::AnalyticsHandle::disabled(),
        Some(url),
        None,
    ));
    (state, signer, jwks_task)
}

fn signed_identity_token(signer: &Ed25519KeyPair, subject: &str, audience: &str) -> String {
    let now = chrono::Utc::now().timestamp();
    let header = serde_json::json!({"alg": "EdDSA", "kid": "test-key"});
    let claims = serde_json::json!({
        "iss": "manabrew-hub",
        "aud": audience,
        "sub": subject,
        "handle": "session-fence-test",
        "iat": now,
        "exp": now + 600
    });
    let input = format!(
        "{}.{}",
        URL_SAFE_NO_PAD.encode(header.to_string()),
        URL_SAFE_NO_PAD.encode(claims.to_string())
    );
    let signature = signer.sign(input.as_bytes());
    format!("{input}.{}", URL_SAFE_NO_PAD.encode(signature.as_ref()))
}

async fn authenticate_identity(
    socket: &mut TestSocket,
    token: Option<String>,
    device: &str,
) -> serde_json::Value {
    send(
        socket,
        serde_json::json!({
            "type": "Authenticate",
            "username": "session-fence-test",
            "password": "test-key",
            "identity": {"token": token, "device": device}
        }),
    )
    .await;
    receive(socket, "AuthResult").await
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn signed_account_reclaims_room_from_another_device() {
    let (state, signer, jwks_task) = signed_identity_fixture().await;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut original, original_task) = test_client(&listener, state.clone()).await;
    let token = signed_identity_token(&signer, "account-owner", "manabrew-relay");
    let first = authenticate_identity(
        &mut original,
        Some(token.clone()),
        "synthetic-first-device-secret",
    )
    .await;
    assert_eq!(first["success"], true);
    let player_id = first["player_id"].as_str().unwrap().to_owned();
    assert!(state.players.get(&player_id).unwrap().name_verified);
    send(
        &mut original,
        serde_json::json!({
            "type": "CreateRoom", "room_name": "Cross-device identity test",
            "max_players": 2, "format": "Commander",
            "protocol_version": manabrew_server::protocol::PROTOCOL_VERSION, "engine": "Forge"
        }),
    )
    .await;
    let room = receive(&mut original, "RoomCreated").await;
    let room_id = room["room_id"].as_str().unwrap().to_owned();

    let mut tampered = token.clone();
    tampered.replace_range(..1, "x");
    for proof in [
        None,
        Some(signed_identity_token(
            &signer,
            "account-foreign",
            "manabrew-relay",
        )),
        Some(signed_identity_token(
            &signer,
            "guest:foreign",
            "manabrew-relay",
        )),
        Some(signed_identity_token(
            &signer,
            "account-owner",
            "wrong-audience",
        )),
        Some(tampered),
    ] {
        let (mut foreign, task) = test_client(&listener, state.clone()).await;
        let denied =
            authenticate_identity(&mut foreign, proof, "synthetic-foreign-device-secret").await;
        assert_eq!(denied["success"], false);
        assert!(denied["player_id"].is_null());
        let _ = foreign.close(None).await;
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("foreign connection must settle")
            .unwrap()
            .unwrap();
    }
    assert_eq!(state.players.len(), 1);
    assert_eq!(state.players.get(&player_id).unwrap().generation, 0);

    let (mut replacement, replacement_task) = test_client(&listener, state.clone()).await;
    let second = authenticate_identity(
        &mut replacement,
        Some(token),
        "synthetic-second-device-secret",
    )
    .await;
    assert_eq!(second["success"], true);
    assert_eq!(second["reconnected"], true);
    assert_eq!(second["player_id"], player_id);
    let update = receive(&mut replacement, "RoomUpdate").await;
    assert_eq!(update["room"]["room_id"], room_id);
    assert_eq!(state.players.get(&player_id).unwrap().generation, 1);
    let _ = original.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), original_task)
        .await
        .expect("original connection must settle")
        .unwrap()
        .unwrap();
    assert!(state.players.get(&player_id).unwrap().connected);
    send(&mut replacement, serde_json::json!({"type": "LeaveRoom"})).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        while state.rooms.contains_key(&room_id) {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("replacement owner must be able to leave");
    let _ = replacement.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), replacement_task)
        .await
        .expect("replacement connection must settle")
        .unwrap()
        .unwrap();
    jwks_task.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn unverified_room_requires_device_proof_before_identity_upgrade() {
    let (state, signer, jwks_task) = signed_identity_fixture().await;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut original, original_task) = test_client(&listener, state.clone()).await;
    let first = authenticate_identity(&mut original, None, "synthetic-first-device-secret").await;
    assert_eq!(first["success"], true);
    let player_id = first["player_id"].as_str().unwrap().to_owned();
    assert!(!state.players.get(&player_id).unwrap().name_verified);
    send(
        &mut original,
        serde_json::json!({
            "type": "CreateRoom", "room_name": "Device identity upgrade test",
            "max_players": 2, "format": "Commander",
            "protocol_version": manabrew_server::protocol::PROTOCOL_VERSION, "engine": "Forge"
        }),
    )
    .await;
    let room = receive(&mut original, "RoomCreated").await;
    let room_id = room["room_id"].as_str().unwrap().to_owned();

    for subject in ["guest:foreign", "account-foreign"] {
        let (mut foreign, task) = test_client(&listener, state.clone()).await;
        let denied = authenticate_identity(
            &mut foreign,
            Some(signed_identity_token(&signer, subject, "manabrew-relay")),
            "synthetic-foreign-device-secret",
        )
        .await;
        assert_eq!(
            denied["success"], false,
            "same handle is not proof of room ownership"
        );
        assert!(denied["player_id"].is_null());
        let _ = foreign.close(None).await;
        tokio::time::timeout(Duration::from_secs(5), task)
            .await
            .expect("foreign connection must settle")
            .unwrap()
            .unwrap();
    }
    assert_eq!(state.players.get(&player_id).unwrap().generation, 0);
    let (mut upgraded, upgraded_task) = test_client(&listener, state.clone()).await;
    let token = signed_identity_token(&signer, "account-owner", "manabrew-relay");
    let second = authenticate_identity(
        &mut upgraded,
        Some(token.clone()),
        "synthetic-first-device-secret",
    )
    .await;
    assert_eq!(second["success"], true);
    assert_eq!(second["player_id"], player_id);
    assert!(state.players.get(&player_id).unwrap().name_verified);
    assert_eq!(
        receive(&mut upgraded, "RoomUpdate").await["room"]["room_id"],
        room_id
    );
    let _ = original.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), original_task)
        .await
        .expect("original connection must settle")
        .unwrap()
        .unwrap();

    let (mut replacement, replacement_task) = test_client(&listener, state.clone()).await;
    let third = authenticate_identity(
        &mut replacement,
        Some(token),
        "synthetic-second-device-secret",
    )
    .await;
    assert_eq!(third["success"], true);
    assert_eq!(third["player_id"], player_id);
    assert_eq!(
        receive(&mut replacement, "RoomUpdate").await["room"]["room_id"],
        room_id
    );
    let _ = upgraded.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), upgraded_task)
        .await
        .expect("upgraded connection must settle")
        .unwrap()
        .unwrap();
    assert_eq!(state.players.get(&player_id).unwrap().generation, 2);
    send(&mut replacement, serde_json::json!({"type": "LeaveRoom"})).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        while state.rooms.contains_key(&room_id) {
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("replacement owner must be able to leave");
    let _ = replacement.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), replacement_task)
        .await
        .expect("replacement connection must settle")
        .unwrap()
        .unwrap();
    jwks_task.abort();
}

async fn named_client(
    listener: &TcpListener,
    state: Arc<ServerState>,
    name: &str,
) -> (TestSocket, JoinHandle<Result<(), ServerError>>, String) {
    let (mut socket, task) = test_client(listener, state).await;
    send(
        &mut socket,
        serde_json::json!({
            "type": "Authenticate",
            "username": name,
            "password": "test-key",
            "identity": {"device": format!("synthetic-device-secret-{name}")}
        }),
    )
    .await;
    let auth = receive(&mut socket, "AuthResult").await;
    assert_eq!(auth["success"], true);
    let id = auth["player_id"].as_str().unwrap().to_string();
    (socket, task, id)
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn explicit_last_human_departure_reopens_finished_hosted_table() {
    assert_explicit_last_human_departure_reopens_hosted_table(
        manabrew_server::protocol::RoomStatus::Finished,
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn explicit_last_human_departure_reopens_active_hosted_table() {
    assert_explicit_last_human_departure_reopens_hosted_table(
        manabrew_server::protocol::RoomStatus::InGame,
    )
    .await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn explicit_last_human_departure_reopens_bot_occupied_lobby() {
    assert_explicit_last_human_departure_reopens_hosted_table(
        manabrew_server::protocol::RoomStatus::Lobby,
    )
    .await;
}

async fn assert_explicit_last_human_departure_reopens_hosted_table(
    status: manabrew_server::protocol::RoomStatus,
) {
    use manabrew_server::{
        lobby,
        protocol::{EngineKind, GameFormat, RoomStatus},
        replay::GameReplayCache,
    };

    let state = Arc::new(ServerState::new(
        "test-key".into(),
        4,
        None,
        analytics::AnalyticsHandle::disabled(),
        None,
        None,
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut host, host_task, host_id) = named_client(&listener, state.clone(), "host").await;
    let (mut human, human_task, human_id) = named_client(&listener, state.clone(), "human").await;
    let (mut bot, bot_task, bot_id) = named_client(&listener, state.clone(), "bot").await;
    let (info, _) = lobby::create_room_sync(
        &state,
        &host_id,
        "Hosted table".into(),
        4,
        GameFormat::Commander,
        manabrew_server::protocol::PROTOCOL_VERSION,
        true,
        EngineKind::Forge,
        None,
        None,
        None,
        None,
        Some(90),
        None,
        None,
    )
    .unwrap();
    let room_id = info.room_id;
    lobby::join_room_sync(&state, &human_id, &room_id, false, false, None, Some(0)).unwrap();
    lobby::join_room_sync(&state, &bot_id, &room_id, false, true, None, Some(1)).unwrap();
    {
        let mut room = state.rooms.get_mut(&room_id).unwrap();
        room.status = if status == RoomStatus::Finished {
            RoomStatus::InGame
        } else {
            status.clone()
        };
        room.game_started = status != RoomStatus::Lobby;
        room.matchmade_bracket = Some(3);
        room.matchmade_bot_fill = true;
        room.pool_max_players = Some(4);
        room.max_players = 2;
        room.auto_start = true;
        let mut replay = GameReplayCache::new(
            "finished-game".into(),
            vec!["human".into(), "bot".into()],
            vec![],
            vec!["human".into()],
            40,
        );
        replay.outcome.reported = status == RoomStatus::Finished;
        replay.outcome.game_over = status == RoomStatus::Finished;
        if status != RoomStatus::Lobby {
            room.replay = Some(replay);
        }
    }
    if status == RoomStatus::Finished {
        lobby::finish_game_sync(&state, &host_id, "finished-game").unwrap();
    }
    send(&mut human, serde_json::json!({"type": "LeaveRoom"})).await;
    send(&mut human, serde_json::json!({"type": "ListRooms"})).await;
    let listing = receive(&mut human, "RoomList").await;
    let listed = listing["rooms"]
        .as_array()
        .unwrap()
        .iter()
        .find(|room| room["room_id"] == room_id)
        .unwrap();
    assert_eq!(
        listed["status"], "Lobby",
        "explicit last human leave must free the table"
    );
    {
        let room = state.rooms.get(&room_id).unwrap();
        assert_eq!(room.status, RoomStatus::Lobby);
        assert!(room.players.is_empty());
        assert!(room.host_connected());
        assert!(room.replay.is_none());
        assert!(room.rematch.is_none());
        assert!(room.matchmade_bracket.is_none());
        assert!(!room.matchmade_bot_fill);
        assert!(room.pool_max_players.is_none());
        assert_eq!(room.max_players, 4);
        assert!(!room.game_started);
        assert!(!room.auto_start);
    }
    assert!(state.players.get(&human_id).unwrap().room_id.is_none());
    assert!(state.players.get(&bot_id).unwrap().room_id.is_none());
    assert_eq!(
        state.players.get(&host_id).unwrap().room_id.as_deref(),
        Some(room_id.as_str())
    );
    let aborted = receive(&mut bot, "GameAborted").await;
    assert_eq!(aborted["room_id"], room_id);
    // A player can immediately occupy the same persistent hosted room again.
    lobby::join_room_sync(&state, &human_id, &room_id, false, false, None, Some(0)).unwrap();
    let _ = human.close(None).await;
    let _ = bot.close(None).await;
    let _ = host.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        human_task.await.unwrap().unwrap();
        bot_task.await.unwrap().unwrap();
        host_task.await.unwrap().unwrap();
    })
    .await
    .expect("test connections must settle");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn hosted_leave_preserves_active_games_and_disconnected_humans() {
    use manabrew_server::{
        lobby,
        protocol::{EngineKind, GameFormat, RoomStatus},
        replay::GameReplayCache,
    };

    for (finished, disconnect_other) in [(false, false), (false, true), (true, true)] {
        let state = Arc::new(ServerState::new(
            "test-key".into(),
            4,
            None,
            analytics::AnalyticsHandle::disabled(),
            None,
            None,
        ));
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let (mut host, host_task, host_id) = named_client(&listener, state.clone(), "host").await;
        let (mut human, human_task, human_id) =
            named_client(&listener, state.clone(), "human").await;
        let (mut other, mut other_task, other_id) =
            named_client(&listener, state.clone(), "other").await;
        let (info, _) = lobby::create_room_sync(
            &state,
            &host_id,
            "Hosted table".into(),
            4,
            GameFormat::Commander,
            manabrew_server::protocol::PROTOCOL_VERSION,
            true,
            EngineKind::Forge,
            None,
            None,
            None,
            None,
            Some(90),
            None,
            None,
        )
        .unwrap();
        let room_id = info.room_id;
        lobby::join_room_sync(&state, &human_id, &room_id, false, false, None, Some(0)).unwrap();
        lobby::join_room_sync(
            &state,
            &other_id,
            &room_id,
            false,
            false,
            None,
            Some(1),
        )
        .unwrap();
        {
            let mut room = state.rooms.get_mut(&room_id).unwrap();
            room.status = RoomStatus::InGame;
            room.game_started = true;
            let mut replay = GameReplayCache::new(
                "retained-game".into(),
                vec!["human".into(), "other".into()],
                vec![],
                vec!["human".into(), "other".into()],
                40,
            );
            replay.outcome.reported = finished;
            replay.outcome.game_over = finished;
            room.replay = Some(replay);
        }
        if finished {
            lobby::finish_game_sync(&state, &host_id, "retained-game").unwrap();
        }
        if disconnect_other {
            let _ = other.close(None).await;
            tokio::time::timeout(Duration::from_secs(5), &mut other_task)
                .await
                .unwrap()
                .unwrap()
                .unwrap();
        }
        send(&mut human, serde_json::json!({"type": "LeaveRoom"})).await;
        send(&mut human, serde_json::json!({"type": "ListRooms"})).await;
        let listing = receive(&mut human, "RoomList").await;
        let listed = listing["rooms"]
            .as_array()
            .unwrap()
            .iter()
            .find(|room| room["room_id"] == room_id)
            .unwrap();
        assert_eq!(
            listed["status"],
            if finished { "Finished" } else { "InGame" }
        );
        {
            let room = state.rooms.get(&room_id).unwrap();
            assert_eq!(room.replay.as_ref().unwrap().game_id, "retained-game");
            assert!(room.players.iter().any(|p| p.player_id == other_id));
        }
        if !disconnect_other {
            let _ = other.close(None).await;
            tokio::time::timeout(Duration::from_secs(5), other_task)
                .await
                .unwrap()
                .unwrap()
                .unwrap();
        }
        let _ = human.close(None).await;
        let _ = host.close(None).await;
        tokio::time::timeout(Duration::from_secs(5), async {
            human_task.await.unwrap().unwrap();
            host_task.await.unwrap().unwrap();
        })
        .await
        .unwrap();
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn retained_host_recovery_requires_original_session_game_and_roster() {
    use manabrew_server::{
        lobby,
        protocol::{EngineKind, GameFormat, PlayerDeckInfo, RoomStatus},
        replay::GameReplayCache,
    };
    use serde_json::json;

    async fn service_client(
        listener: &TcpListener,
        state: Arc<ServerState>,
        name: &str,
    ) -> (TestSocket, JoinHandle<Result<(), ServerError>>, serde_json::Value) {
        let (mut socket, task) = test_client(listener, state).await;
        send(&mut socket, json!({
            "type": "Authenticate", "username": name, "password": "test-key",
            "service": true, "identity": {"device": format!("fixture-service-{name}")}
        })).await;
        let auth = receive(&mut socket, "AuthResult").await;
        assert_eq!(auth["success"], true);
        (socket, task, auth)
    }

    async fn rejected(socket: &mut TestSocket, request: serde_json::Value) {
        send(socket, request).await;
        let error = receive(socket, "Error").await;
        assert_eq!(error["code"], "invalid_resume_token");
    }

    let state = Arc::new(ServerState::new(
        "test-key".into(), 4, None, analytics::AnalyticsHandle::disabled(), None, None,
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut host, host_task, auth) = service_client(&listener, state.clone(), "recovery-host").await;
    let host_id = auth["player_id"].as_str().unwrap().to_owned();
    let (mut human, human_task, human_id) = named_client(&listener, state.clone(), "human").await;
    let (mut bot, bot_task, bot_id) = named_client(&listener, state.clone(), "bot").await;
    let (mut foreign, foreign_task, _) = service_client(&listener, state.clone(), "foreign-host").await;
    let (info, _) = lobby::create_room_sync(
        &state, &host_id, "Retained game fixture".into(), 4,
        GameFormat::Commander, manabrew_server::protocol::PROTOCOL_VERSION, true,
        EngineKind::Forge, None, None, None, None, Some(90), None, None,
    ).unwrap();
    let room_id = info.room_id;
    lobby::join_room_sync(&state, &human_id, &room_id, false, false, None, Some(0)).unwrap();
    lobby::join_room_sync(&state, &bot_id, &room_id, false, true, None, Some(2)).unwrap();

    let game_id = "retained-game";
    let names = vec!["human".to_string(), "bot".to_string()];
    let decks: Vec<_> = names.iter().map(|name| PlayerDeckInfo {
        username: name.clone(),
        deck_name: format!("{name} deck"),
        deck: Default::default(),
        published_deck_id: None,
        commander_name: None,
        avatar_url: None,
    }).collect();
    let cached = json!({"kind":"state","state":{"gameId":game_id}});
    let token = {
        let mut room = state.rooms.get_mut(&room_id).unwrap();
        room.status = RoomStatus::InGame;
        room.game_started = true;
        let mut replay = GameReplayCache::new(
            game_id.into(), names.clone(), decks.clone(), vec!["human".into()], 40,
        );
        replay.last_state = Some(cached.clone());
        room.replay = Some(replay);
        room.resume_token.clone()
    };
    let request = json!({
        "type":"ResumeRetainedRoom", "room_id":room_id, "resume_token":token,
        "room_name":"Retained game fixture", "max_players":4, "format":"Commander",
        "hosted":true, "engine":"Forge", "player_order":names, "seat_indices":[0,2],
        "player_decks":decks, "starting_life":40, "bot_players":["bot"], "game_id":game_id
    });

    host.close(None).await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), host_task).await.unwrap().unwrap().unwrap();
    assert!(!state.players.get(&host_id).unwrap().connected);
    let (mut host, host_task, reclaimed) = service_client(&listener, state.clone(), "recovery-host").await;
    assert_eq!(reclaimed["reconnected"], true);
    assert_eq!(reclaimed["player_id"], host_id);

    // Every rejected request leaves the original game and authority intact.
    rejected(&mut foreign, request.clone()).await;
    rejected(&mut human, request.clone()).await;
    for (field, value) in [
        ("room_id", json!("absent-room")),
        ("resume_token", json!("wrong-token")),
        ("game_id", json!("stale-game")),
        ("player_order", json!(["bot", "human"])),
        ("seat_indices", json!([2,0])),
        ("seat_indices", serde_json::Value::Null),
        ("bot_players", json!([])),
        ("player_decks", json!([])),
        ("starting_life", json!(20)),
        ("hosted", json!(false)),
        ("engine", json!("Manabrew")),
    ] {
        let mut invalid = request.clone();
        invalid[field] = value;
        rejected(&mut host, invalid).await;
    }
    send(&mut host, request.clone()).await;
    let resumed = receive(&mut host, "RoomResumed").await;
    assert_eq!(resumed["room"]["room_id"], room_id);
    assert_eq!(resumed["room"]["host"], "recovery-host");
    assert_eq!(resumed["room"]["status"], "InGame");
    assert_eq!(state.rooms.len(), 1);
    {
        let room = state.rooms.get(&room_id).unwrap();
        assert_eq!(room.host_player_id, host_id);
        assert_eq!(room.resume_token, token);
        let replay = room.replay.as_ref().unwrap();
        assert_eq!(replay.game_id, game_id);
        assert_eq!(replay.last_state, Some(cached));
        assert_eq!(room.players.len(), 2);
    }
    send(&mut host, json!({"type":"RequestResync"})).await;
    let started = receive(&mut host, "GameStarted").await;
    assert_eq!(started["game_id"], game_id);
    assert_eq!(started["player_order"], json!(names));

    // An outcome already recorded, a finished room and a lost room can
    // never become authorized via the new message, even with the real token.
    {
        let mut room = state.rooms.get_mut(&room_id).unwrap();
        room.replay.as_mut().unwrap().outcome.reported = true;
    }
    rejected(&mut host, request.clone()).await;
    {
        let mut room = state.rooms.get_mut(&room_id).unwrap();
        room.status = RoomStatus::Finished;
    }
    rejected(&mut host, request.clone()).await;
    state.rooms.remove(&room_id).unwrap();
    rejected(&mut host, request).await;
    assert!(state.rooms.is_empty());

    for socket in [&mut host, &mut human, &mut bot, &mut foreign] {
        let _ = socket.close(None).await;
    }
    tokio::time::timeout(Duration::from_secs(5), async {
        host_task.await.unwrap().unwrap();
        human_task.await.unwrap().unwrap();
        bot_task.await.unwrap().unwrap();
        foreign_task.await.unwrap().unwrap();
    }).await.unwrap();
}


#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn unbound_hosted_seat_cannot_be_reclaimed() {
    use manabrew_server::{
        lobby,
        protocol::{EngineKind, GameFormat, RoomStatus},
        replay::GameReplayCache,
    };

    let state = Arc::new(ServerState::new(
        "test-key".into(), 4, None, analytics::AnalyticsHandle::disabled(), None, None,
    ));
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let (mut host, host_task, host_id) = named_client(&listener, state.clone(), "host").await;
    let (mut human, human_task, human_id) =
        named_client(&listener, state.clone(), "human").await;
    let (mut legacy, legacy_task) = test_client(&listener, state.clone()).await;
    let auth = authenticate_test_client(&mut legacy).await;
    let legacy_id = auth["player_id"].as_str().unwrap().to_owned();

    let (info, _) = lobby::create_room_sync(
        &state, &host_id, "Hosted seat ownership".into(), 4,
        GameFormat::Commander, manabrew_server::protocol::PROTOCOL_VERSION, true,
        EngineKind::Forge, None, None, None, None, Some(90), None, None,
    ).unwrap();
    let room_id = info.room_id;
    lobby::join_room_sync(&state, &human_id, &room_id, false, false, None, Some(0)).unwrap();
    lobby::join_room_sync(&state, &legacy_id, &room_id, false, false, None, Some(2)).unwrap();

    // Model a retained legacy session that never supplied durable proof.
    state.players.get_mut(&legacy_id).unwrap().identity.clear();
    {
        let mut room = state.rooms.get_mut(&room_id).unwrap();
        room.status = RoomStatus::InGame;
        room.game_started = true;
        room.replay = Some(GameReplayCache::new(
            "ownership-guard-game".into(),
            vec!["human".into(), "session-fence-test".into()],
            vec![], vec!["human".into(), "session-fence-test".into()], 40,
        ));
    }
    legacy.close(None).await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), legacy_task)
        .await.unwrap().unwrap().unwrap();
    assert!(!state.players.get(&legacy_id).unwrap().connected);

    for status in [RoomStatus::InGame, RoomStatus::Finished] {
        state.rooms.get_mut(&room_id).unwrap().status = status;
        let (mut replacement, replacement_task) = test_client(&listener, state.clone()).await;
        let rejected = authenticate_identity(
            &mut replacement, None, "synthetic-other-device",
        ).await;
        assert_eq!(rejected["success"], false);
        assert!(rejected["player_id"].is_null());
        let _ = replacement.close(None).await;
        tokio::time::timeout(Duration::from_secs(5), replacement_task)
            .await.unwrap().unwrap().unwrap();
        let player = state.players.get(&legacy_id).unwrap();
        assert!(!player.connected);
        assert!(player.identity.is_empty());
        assert_eq!(player.generation, 0);
        drop(player);
        let room = state.rooms.get(&room_id).unwrap();
        assert_eq!(room.replay.as_ref().unwrap().game_id, "ownership-guard-game");
        assert!(room.players.iter().any(|p| p.player_id == legacy_id && p.seat_index == 2));
    }

    let _ = human.close(None).await;
    let _ = host.close(None).await;
    tokio::time::timeout(Duration::from_secs(5), async {
        human_task.await.unwrap().unwrap();
        host_task.await.unwrap().unwrap();
    }).await.unwrap();
}
