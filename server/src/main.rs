/// Swords of Survival — Game Server
///
/// Authoritative game server using actix-web + actix-ws.
/// - GET /api/health — health check endpoint
/// - GET /ws — WebSocket endpoint for game communication
///
/// The server loads game content from ../content/ (configurable via CONTENT_DIR).
/// All game state mutations happen server-side. Clients send input intents via
/// WebSocket and receive state updates.
///
/// Architecture: Hub-and-spoke space model. A persistent hub space is created on
/// startup. Players connect, get assigned an identity, and can create/join spoke
/// spaces (game sessions) or transition between spaces.
mod content;
mod game;
mod party;
mod player;
mod protocol;
mod session;
mod space;

use std::collections::HashMap;
use std::sync::Mutex;

use actix_cors::Cors;
use actix_web::{web, App, HttpRequest, HttpResponse, HttpServer};
use log::{error, info, warn};
use uuid::Uuid;

use crate::player::PlayerRegistry;
use crate::protocol::{
    error_codes, ClientMessage, EmptyPayload, ErrorPayload, ServerMessage,
};
use crate::session::{PlayerConnection, SessionManager};

/// Shared application state, protected by a Mutex.
///
/// For iter-0, a single Mutex is acceptable. Future iterations may use
/// per-session locks or actor-based concurrency.
pub struct AppState {
    session_manager: SessionManager,
    /// Connected players keyed by player ID (legacy tracking).
    connections: HashMap<String, PlayerConnection>,
    /// Player identity registry.
    player_registry: PlayerRegistry,
}

/// Health check endpoint: GET /api/health
async fn health() -> HttpResponse {
    HttpResponse::Ok().json(serde_json::json!({ "status": "ok" }))
}

/// WebSocket endpoint: GET /ws
async fn ws_handler(
    req: HttpRequest,
    body: web::Payload,
    data: web::Data<Mutex<AppState>>,
) -> Result<HttpResponse, actix_web::Error> {
    let (response, mut session, msg_stream) = actix_ws::handle(&req, body)?;

    let player_id = Uuid::new_v4().to_string();
    info!("WebSocket connected: player_id={player_id}");

    // Register connection (not yet in a session)
    {
        let mut state = data
            .lock()
            .map_err(|_| actix_web::error::ErrorInternalServerError("lock poisoned"))?;
        state.connections.insert(
            player_id.clone(),
            PlayerConnection {
                player_id: player_id.clone(),
                username: String::new(),
                session_id: None,
            },
        );
        state.player_registry.register(player_id.clone());
    }

    let data_clone = data.clone();
    let pid = player_id.clone();

    actix_web::rt::spawn(async move {
        use actix_ws::AggregatedMessage;

        let mut stream = msg_stream.aggregate_continuations().max_continuation_size(65_536);

        while let Some(msg) = stream.recv().await {
            match msg {
                Ok(AggregatedMessage::Text(text)) => {
                    let messages =
                        handle_text_message(&data_clone, &pid, &text);
                    for msg in messages {
                        let json = match serde_json::to_string(&msg) {
                            Ok(j) => j,
                            Err(e) => {
                                error!("Failed to serialize message: {e}");
                                continue;
                            }
                        };
                        if session.text(json).await.is_err() {
                            // Connection closed
                            break;
                        }
                    }
                }
                Ok(AggregatedMessage::Ping(bytes)) => {
                    if session.pong(&bytes).await.is_err() {
                        break;
                    }
                }
                Ok(AggregatedMessage::Close(_)) => {
                    break;
                }
                Err(e) => {
                    warn!("WebSocket error for {pid}: {e}");
                    break;
                }
                _ => {}
            }
        }

        // Clean up on disconnect
        info!("WebSocket disconnected: player_id={pid}");
        handle_disconnect(&data_clone, &pid);
        let _ = session.close(None).await;
    });

    Ok(response)
}

/// Process a text message from a WebSocket client.
/// Returns messages to send back to the sender.
///
/// Note: In iter-0, we don't have a mechanism to push messages to other
/// connected players' WebSocket sessions from here. The `to_others` messages
/// from SessionResponse are logged but not delivered. Future iterations will
/// use an actor/channel model for cross-connection messaging.
fn handle_text_message(
    data: &web::Data<Mutex<AppState>>,
    player_id: &str,
    text: &str,
) -> Vec<ServerMessage> {
    let client_msg: ClientMessage = match serde_json::from_str(text) {
        Ok(m) => m,
        Err(e) => {
            warn!("Invalid message from {player_id}: {e}");
            return vec![ServerMessage::Error(ErrorPayload {
                code: error_codes::INVALID_MESSAGE.to_string(),
                message: format!("Invalid message: {e}"),
            })];
        }
    };

    let mut state = match data.lock() {
        Ok(s) => s,
        Err(_) => {
            error!("Lock poisoned");
            return vec![ServerMessage::Error(ErrorPayload {
                code: "internal_error".to_string(),
                message: "Internal server error".to_string(),
            })];
        }
    };

    match client_msg {
        ClientMessage::CreateSession(payload) => {
            // Update username
            if let Some(conn) = state.connections.get_mut(player_id) {
                conn.username = payload.username.clone();
            }
            state
                .player_registry
                .set_username(player_id, payload.username.clone());

            let resp = state.session_manager.create_session(
                player_id,
                &payload.username,
                payload.room_id.as_deref(),
            );

            // Track session membership
            if let Some(ServerMessage::SessionCreated(ref info)) = resp.to_sender.first() {
                if let Some(conn) = state.connections.get_mut(player_id) {
                    conn.session_id = Some(info.session_id.clone());
                }
                if let Some(identity) = state.player_registry.get_mut(player_id) {
                    identity.session_id = Some(info.session_id.clone());
                    identity.current_space_id = Some(info.session_id.clone());
                }
            }

            resp.to_sender
        }

        ClientMessage::Join(payload) => {
            if let Some(conn) = state.connections.get_mut(player_id) {
                conn.username = payload.username.clone();
            }
            state
                .player_registry
                .set_username(player_id, payload.username.clone());

            if let Some(session_id) = &payload.session_id {
                let resp = state.session_manager.join_session(
                    player_id,
                    &payload.username,
                    session_id,
                );

                // Track session membership
                if let Some(ServerMessage::SessionJoined(ref info)) = resp.to_sender.first() {
                    if let Some(conn) = state.connections.get_mut(player_id) {
                        conn.session_id = Some(info.session_id.clone());
                    }
                    if let Some(identity) = state.player_registry.get_mut(player_id) {
                        identity.session_id = Some(info.session_id.clone());
                        identity.current_space_id = Some(info.session_id.clone());
                    }
                }

                // Log messages for other players (can't deliver in iter-0 without channels)
                for (target_id, msg) in &resp.to_others {
                    info!("Would notify {target_id}: {msg:?}");
                }

                resp.to_sender
            } else {
                // No session ID — create a new session
                let resp = state.session_manager.create_session(
                    player_id,
                    &payload.username,
                    None,
                );

                if let Some(ServerMessage::SessionCreated(ref info)) = resp.to_sender.first() {
                    if let Some(conn) = state.connections.get_mut(player_id) {
                        conn.session_id = Some(info.session_id.clone());
                    }
                    if let Some(identity) = state.player_registry.get_mut(player_id) {
                        identity.session_id = Some(info.session_id.clone());
                        identity.current_space_id = Some(info.session_id.clone());
                    }
                }

                resp.to_sender
            }
        }

        ClientMessage::Move(payload) => {
            let session_id = state
                .connections
                .get(player_id)
                .and_then(|c| c.session_id.clone());

            match session_id {
                Some(sid) => {
                    let resp = state.session_manager.handle_move(
                        player_id,
                        &sid,
                        payload.direction,
                    );

                    // If an exit transition was triggered, update session tracking.
                    if let Some(ref new_space) = resp.new_space_id {
                        if let Some(conn) = state.connections.get_mut(player_id) {
                            conn.session_id = Some(new_space.clone());
                        }
                        if let Some(identity) = state.player_registry.get_mut(player_id) {
                            identity.session_id = Some(new_space.clone());
                            identity.current_space_id = Some(new_space.clone());
                        }
                    }

                    for (target_id, msg) in &resp.to_others {
                        info!("Would notify {target_id}: {msg:?}");
                    }

                    resp.to_sender
                }
                None => {
                    vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::NOT_IN_SESSION.to_string(),
                        message: "You must join a session first".to_string(),
                    })]
                }
            }
        }

        ClientMessage::Action(payload) => {
            let session_id = state
                .connections
                .get(player_id)
                .and_then(|c| c.session_id.clone());

            match session_id {
                Some(_sid) => {
                    // Actions are a stub for iter-0
                    warn!(
                        "Action '{}' from {player_id} (target: {:?}) — not implemented",
                        payload.action, payload.target
                    );
                    vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::UNKNOWN_ACTION.to_string(),
                        message: format!(
                            "Action '{}' is not yet implemented",
                            payload.action
                        ),
                    })]
                }
                None => {
                    vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::NOT_IN_SESSION.to_string(),
                        message: "You must join a session first".to_string(),
                    })]
                }
            }
        }

        ClientMessage::Leave(_) => {
            let conn = state.connections.get(player_id).cloned();
            match conn {
                Some(c) if c.session_id.is_some() => {
                    let sid = c.session_id.as_ref().expect("checked above");
                    let resp = state.session_manager.leave_session(
                        player_id,
                        &c.username,
                        sid,
                    );

                    if let Some(conn) = state.connections.get_mut(player_id) {
                        conn.session_id = None;
                    }
                    if let Some(identity) = state.player_registry.get_mut(player_id) {
                        identity.session_id = None;
                        identity.current_space_id = None;
                    }

                    for (target_id, msg) in &resp.to_others {
                        info!("Would notify {target_id}: {msg:?}");
                    }

                    resp.to_sender
                }
                _ => {
                    vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::NOT_IN_SESSION.to_string(),
                        message: "Not in a session".to_string(),
                    })]
                }
            }
        }

        ClientMessage::Ping(_) => {
            vec![ServerMessage::Pong(EmptyPayload {})]
        }

        ClientMessage::SpaceTransition(payload) => {
            let current_space = state
                .player_registry
                .get(player_id)
                .and_then(|p| p.current_space_id.clone());

            match current_space {
                Some(from_space_id) => {
                    let username = state
                        .player_registry
                        .get(player_id)
                        .map(|p| p.username.clone())
                        .unwrap_or_default();

                    let resp = state.session_manager.handle_space_transition(
                        player_id,
                        &username,
                        &from_space_id,
                        &payload.target_space_id,
                    );

                    // Update player's current space tracking
                    if resp.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_))) {
                        if let Some(identity) = state.player_registry.get_mut(player_id) {
                            identity.current_space_id =
                                Some(payload.target_space_id.clone());
                            // Update session_id if transitioning to a spoke
                            identity.session_id =
                                Some(payload.target_space_id.clone());
                        }
                        if let Some(conn) = state.connections.get_mut(player_id) {
                            conn.session_id = Some(payload.target_space_id);
                        }
                    }

                    for (target_id, msg) in &resp.to_others {
                        info!("Would notify {target_id}: {msg:?}");
                    }

                    resp.to_sender
                }
                None => {
                    vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::NOT_IN_SESSION.to_string(),
                        message: "Not currently in a space".to_string(),
                    })]
                }
            }
        }
    }
}

/// Handle player disconnect — clean up session membership.
fn handle_disconnect(data: &web::Data<Mutex<AppState>>, player_id: &str) {
    let mut state = match data.lock() {
        Ok(s) => s,
        Err(_) => {
            error!("Lock poisoned during disconnect cleanup");
            return;
        }
    };

    // Clean up from space/session
    let conn = state.connections.remove(player_id);
    if let Some(conn) = conn {
        if let Some(session_id) = &conn.session_id {
            let resp = state.session_manager.leave_session(
                player_id,
                &conn.username,
                session_id,
            );
            for (target_id, msg) in &resp.to_others {
                info!("Would notify {target_id} of disconnect: {msg:?}");
            }
        }
    }

    // Deregister player identity
    state.player_registry.deregister(player_id);
}

/// Build the actix-web App (used by both main and tests).
pub fn build_app(
    state: web::Data<Mutex<AppState>>,
) -> App<
    impl actix_web::dev::ServiceFactory<
        actix_web::dev::ServiceRequest,
        Config = (),
        Response = actix_web::dev::ServiceResponse<impl actix_web::body::MessageBody>,
        Error = actix_web::Error,
        InitError = (),
    >,
> {
    let cors = Cors::default()
        .allow_any_origin()
        .allow_any_method()
        .allow_any_header()
        .max_age(3600);

    App::new()
        .app_data(state)
        .wrap(cors)
        .route("/api/health", web::get().to(health))
        .route("/ws", web::get().to(ws_handler))
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    env_logger::init_from_env(env_logger::Env::default().default_filter_or("info"));

    info!("Loading game content...");
    let default_room = match content::load_room_by_id(game::DEFAULT_ROOM_ID) {
        Ok(room) => {
            info!(
                "Loaded room '{}' ({}x{})",
                room.name, room.width, room.height
            );
            room
        }
        Err(e) => {
            error!("Failed to load default room: {e}");
            return Err(std::io::Error::other(
                format!("Failed to load default room: {e}"),
            ));
        }
    };

    let session_manager = SessionManager::new(default_room);
    info!(
        "Hub space created: id={}",
        session_manager.hub_space_id()
    );

    let app_state = web::Data::new(Mutex::new(AppState {
        session_manager,
        connections: HashMap::new(),
        player_registry: PlayerRegistry::new(),
    }));

    let bind_addr = "127.0.0.1:8080";
    info!("Starting Swords of Survival server on {bind_addr}");

    HttpServer::new(move || build_app(app_state.clone()))
        .bind(bind_addr)?
        .run()
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use actix_web::test;

    fn test_app_state() -> web::Data<Mutex<AppState>> {
        let room_def = content::RoomDefinition {
            id: "test".to_string(),
            name: "Test Room".to_string(),
            width: 5,
            height: 3,
            description: None,
            space_type: None,
            tiles: vec![
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
                vec!["#".into(), ".".into(), ".".into(), ".".into(), "#".into()],
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
            ],
            spawn_points: vec![
                protocol::Position { x: 1, y: 1 },
                protocol::Position { x: 3, y: 1 },
            ],
            entities: vec![],
            exits: vec![],
        };
        web::Data::new(Mutex::new(AppState {
            session_manager: SessionManager::new(room_def),
            connections: HashMap::new(),
            player_registry: PlayerRegistry::new(),
        }))
    }

    #[actix_web::test]
    async fn test_health_endpoint() {
        let state = test_app_state();
        let app = test::init_service(build_app(state)).await;

        let req = test::TestRequest::get().uri("/api/health").to_request();
        let resp = test::call_service(&app, req).await;
        assert!(resp.status().is_success());

        let body: serde_json::Value = test::read_body_json(resp).await;
        assert_eq!(body["status"], "ok");
    }

    #[actix_web::test]
    async fn test_health_returns_json_content_type() {
        let state = test_app_state();
        let app = test::init_service(build_app(state)).await;

        let req = test::TestRequest::get().uri("/api/health").to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(
            resp.headers()
                .get("content-type")
                .and_then(|v| v.to_str().ok()),
            Some("application/json")
        );
    }

    #[actix_web::test]
    async fn test_handle_text_message_ping() {
        let state = test_app_state();
        let player_id = "test-player";

        // Register a connection
        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(&state, player_id, r#"{"type":"ping","payload":{}}"#);
        assert_eq!(msgs.len(), 1);
        assert!(matches!(msgs[0], ServerMessage::Pong(_)));
    }

    #[actix_web::test]
    async fn test_handle_text_message_invalid_json() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(&state, player_id, "not json");
        assert_eq!(msgs.len(), 1);
        match &msgs[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::INVALID_MESSAGE);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[actix_web::test]
    async fn test_handle_text_message_create_session() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"create_session","payload":{"username":"Alice"}}"#,
        );
        // SessionCreated + SpaceEntered
        assert!(msgs.len() >= 1);
        match &msgs[0] {
            ServerMessage::SessionCreated(info) => {
                assert_eq!(info.player_count, 1);
                assert_eq!(info.room_id, "test");
                assert_eq!(info.player_id, player_id);
            }
            other => panic!("Expected SessionCreated, got {other:?}"),
        }

        // Verify connection tracks session
        let s = state.lock().unwrap();
        let conn = s.connections.get(player_id).unwrap();
        assert!(conn.session_id.is_some());
    }

    #[actix_web::test]
    async fn test_handle_text_message_move_without_session() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"move","payload":{"direction":"up"}}"#,
        );
        assert_eq!(msgs.len(), 1);
        match &msgs[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::NOT_IN_SESSION);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[actix_web::test]
    async fn test_handle_text_message_move_in_session() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        // Create session first
        handle_text_message(
            &state,
            player_id,
            r#"{"type":"create_session","payload":{"username":"Alice"}}"#,
        );

        // Now move
        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"move","payload":{"direction":"right"}}"#,
        );
        assert_eq!(msgs.len(), 1);
        match &msgs[0] {
            ServerMessage::StateUpdate(gs) => {
                let player = gs.players.get(player_id).expect("player in state");
                // Started at (1,1), moved right to (2,1)
                assert_eq!(player.position, protocol::Position { x: 2, y: 1 });
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
        }
    }

    #[actix_web::test]
    async fn test_handle_text_message_leave_without_session() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"leave","payload":{}}"#,
        );
        assert_eq!(msgs.len(), 1);
        match &msgs[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::NOT_IN_SESSION);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[actix_web::test]
    async fn test_handle_disconnect_cleans_up() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        // Create session
        handle_text_message(
            &state,
            player_id,
            r#"{"type":"create_session","payload":{"username":"Alice"}}"#,
        );

        // Disconnect
        handle_disconnect(&state, player_id);

        let s = state.lock().unwrap();
        assert!(!s.connections.contains_key(player_id));
        assert!(!s.player_registry.contains(player_id));
        // Session should be cleaned up (was only player)
        assert!(s
            .session_manager
            .find_session_for_player(player_id)
            .is_none());
    }

    // ─── Space transition tests ──────────────────────────────────────────────

    #[actix_web::test]
    async fn test_handle_text_message_space_transition() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        // Create a spoke session
        let create_msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"create_session","payload":{"username":"Alice"}}"#,
        );
        let spoke_id = match &create_msgs[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        // Get hub ID
        let hub_id = {
            let s = state.lock().unwrap();
            s.session_manager.hub_space_id().to_string()
        };

        // Transition to hub
        let transition_json = format!(
            r#"{{"type":"space_transition","payload":{{"targetSpaceId":"{}"}}}}"#,
            hub_id
        );
        let msgs = handle_text_message(&state, player_id, &transition_json);

        // Should have SpaceLeft + SpaceEntered
        let has_left = msgs.iter().any(|m| matches!(m, ServerMessage::SpaceLeft(_)));
        let has_entered = msgs.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_)));
        assert!(has_left, "Should have SpaceLeft for spoke");
        assert!(has_entered, "Should have SpaceEntered for hub");

        // Old spoke should be cleaned up
        let s = state.lock().unwrap();
        assert!(s.session_manager.get_state(&spoke_id).is_none());
    }

    #[actix_web::test]
    async fn test_handle_text_message_space_transition_without_space() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"space_transition","payload":{"targetSpaceId":"some-space"}}"#,
        );
        assert_eq!(msgs.len(), 1);
        match &msgs[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::NOT_IN_SESSION);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[actix_web::test]
    async fn test_session_created_includes_player_id() {
        let state = test_app_state();
        let player_id = "test-player";

        {
            let mut s = state.lock().unwrap();
            s.connections.insert(
                player_id.to_string(),
                PlayerConnection {
                    player_id: player_id.to_string(),
                    username: String::new(),
                    session_id: None,
                },
            );
            s.player_registry.register(player_id.to_string());
        }

        let msgs = handle_text_message(
            &state,
            player_id,
            r#"{"type":"create_session","payload":{"username":"Alice"}}"#,
        );
        match &msgs[0] {
            ServerMessage::SessionCreated(info) => {
                assert_eq!(info.player_id, player_id);
            }
            other => panic!("Expected SessionCreated, got {other:?}"),
        }
    }
}
