/// Session management — game-agnostic session layer.
///
/// The `SessionManager` manages game sessions. Each session has a unique ID,
/// a player list, and a `GameInstance`. The session layer is transport-agnostic:
/// it doesn't know about WebSockets. It receives commands and produces responses.
use std::collections::HashMap;

use uuid::Uuid;

use crate::content::{self, RoomDefinition};
use crate::game::{GameInstance, MoveError, MAX_PLAYERS};
use crate::protocol::{
    error_codes, Direction, EmptyPayload, ErrorPayload, GameState,
    PlayerJoinedPayload, PlayerLeftPayload, ServerMessage, SessionInfo,
};

/// Tracks which session a connected player is in.
#[derive(Debug, Clone)]
pub struct PlayerConnection {
    #[allow(dead_code)]
    pub player_id: String,
    pub username: String,
    pub session_id: Option<String>,
}

/// Manages all active game sessions.
#[derive(Debug)]
pub struct SessionManager {
    sessions: HashMap<String, GameSession>,
    /// Default room definition, loaded at startup.
    default_room: RoomDefinition,
    /// Additional room definitions keyed by ID.
    rooms: HashMap<String, RoomDefinition>,
}

/// A single game session.
#[derive(Debug)]
pub struct GameSession {
    pub game: GameInstance,
    /// Set of player IDs in this session.
    pub player_ids: Vec<String>,
}

/// Result of processing a client command: messages to send back.
pub struct SessionResponse {
    /// Messages to send to the requesting player.
    pub to_sender: Vec<ServerMessage>,
    /// Messages to broadcast to all OTHER players in the session.
    pub to_others: Vec<(String, ServerMessage)>,
}

impl SessionResponse {
    fn error(code: &str, message: &str) -> Self {
        Self {
            to_sender: vec![ServerMessage::Error(ErrorPayload {
                code: code.to_string(),
                message: message.to_string(),
            })],
            to_others: vec![],
        }
    }

    fn single(msg: ServerMessage) -> Self {
        Self {
            to_sender: vec![msg],
            to_others: vec![],
        }
    }
}

impl SessionManager {
    /// Create a new session manager, loading the default room.
    pub fn new(default_room: RoomDefinition) -> Self {
        let mut rooms = HashMap::new();
        rooms.insert(default_room.id.clone(), default_room.clone());
        Self {
            sessions: HashMap::new(),
            default_room,
            rooms,
        }
    }

    /// Create a new game session.
    pub fn create_session(
        &mut self,
        player_id: &str,
        username: &str,
        room_id: Option<&str>,
    ) -> SessionResponse {
        let room_def = match room_id {
            Some(id) => {
                // Try cached rooms first, then load from disk
                if let Some(def) = self.rooms.get(id) {
                    def.clone()
                } else {
                    match content::load_room_by_id(id) {
                        Ok(def) => {
                            self.rooms.insert(def.id.clone(), def.clone());
                            def
                        }
                        Err(e) => {
                            return SessionResponse::error(
                                error_codes::SESSION_NOT_FOUND,
                                &format!("Room not found: {e}"),
                            );
                        }
                    }
                }
            }
            None => self.default_room.clone(),
        };

        let session_id = Uuid::new_v4().to_string();
        let mut game = match GameInstance::new(session_id.clone(), &room_def) {
            Ok(g) => g,
            Err(e) => {
                return SessionResponse::error(
                    error_codes::SESSION_NOT_FOUND,
                    &format!("Failed to create game: {e}"),
                );
            }
        };

        // Add the creating player
        game.add_player(player_id.to_string(), username.to_string());

        let room_id = room_def.id.clone();
        let session = GameSession {
            game,
            player_ids: vec![player_id.to_string()],
        };

        let info = SessionInfo {
            session_id: session_id.clone(),
            player_count: 1,
            max_players: MAX_PLAYERS,
            room_id,
        };

        self.sessions.insert(session_id, session);

        SessionResponse::single(ServerMessage::SessionCreated(info))
    }

    /// Join an existing session.
    pub fn join_session(
        &mut self,
        player_id: &str,
        username: &str,
        session_id: &str,
    ) -> SessionResponse {
        let session = match self.sessions.get_mut(session_id) {
            Some(s) => s,
            None => {
                return SessionResponse::error(
                    error_codes::SESSION_NOT_FOUND,
                    &format!("No session with ID '{session_id}'"),
                );
            }
        };

        if session.game.player_count() >= MAX_PLAYERS {
            return SessionResponse::error(
                error_codes::SESSION_FULL,
                "Session has reached maximum players",
            );
        }

        // Add the player
        session
            .game
            .add_player(player_id.to_string(), username.to_string());
        session.player_ids.push(player_id.to_string());

        let info = SessionInfo {
            session_id: session_id.to_string(),
            player_count: session.game.player_count(),
            max_players: MAX_PLAYERS,
            room_id: session.game.room.id.clone(),
        };

        // Notify others
        let join_msg = ServerMessage::PlayerJoined(PlayerJoinedPayload {
            player_id: player_id.to_string(),
            username: username.to_string(),
        });

        let others: Vec<(String, ServerMessage)> = session
            .player_ids
            .iter()
            .filter(|id| id.as_str() != player_id)
            .map(|id| (id.clone(), join_msg.clone()))
            .collect();

        SessionResponse {
            to_sender: vec![ServerMessage::SessionJoined(info)],
            to_others: others,
        }
    }

    /// Leave a session.
    pub fn leave_session(
        &mut self,
        player_id: &str,
        username: &str,
        session_id: &str,
    ) -> SessionResponse {
        let session = match self.sessions.get_mut(session_id) {
            Some(s) => s,
            None => {
                return SessionResponse::error(
                    error_codes::NOT_IN_SESSION,
                    "Not in a session",
                );
            }
        };

        session.game.remove_player(player_id);
        session.player_ids.retain(|id| id != player_id);

        let leave_msg = ServerMessage::PlayerLeft(PlayerLeftPayload {
            player_id: player_id.to_string(),
            username: username.to_string(),
        });

        let others: Vec<(String, ServerMessage)> = session
            .player_ids
            .iter()
            .map(|id| (id.clone(), leave_msg.clone()))
            .collect();

        // Clean up empty sessions
        if session.player_ids.is_empty() {
            self.sessions.remove(session_id);
        }

        SessionResponse {
            to_sender: vec![],
            to_others: others,
        }
    }

    /// Process a move command.
    pub fn handle_move(
        &mut self,
        player_id: &str,
        session_id: &str,
        direction: Direction,
    ) -> SessionResponse {
        let session = match self.sessions.get_mut(session_id) {
            Some(s) => s,
            None => {
                return SessionResponse::error(
                    error_codes::NOT_IN_SESSION,
                    "Not in a session",
                );
            }
        };

        match session.game.move_player(player_id, direction) {
            Ok(_new_pos) => {
                session.game.advance_tick();
                let state = session.game.snapshot();
                let update = ServerMessage::StateUpdate(state);

                // Broadcast to all players including the mover
                let others: Vec<(String, ServerMessage)> = session
                    .player_ids
                    .iter()
                    .filter(|id| id.as_str() != player_id)
                    .map(|id| (id.clone(), update.clone()))
                    .collect();

                SessionResponse {
                    to_sender: vec![update],
                    to_others: others,
                }
            }
            Err(e) => {
                let msg = match e {
                    MoveError::PlayerNotFound => "Player not found in game",
                    MoveError::OutOfBounds => "Move would go out of bounds",
                    MoveError::NotWalkable => "Can't walk through that tile",
                };
                SessionResponse::error(error_codes::INVALID_MOVE, msg)
            }
        }
    }

    /// Get the current game state for a session.
    #[allow(dead_code)]
    pub fn get_state(&self, session_id: &str) -> Option<GameState> {
        self.sessions
            .get(session_id)
            .map(|s| s.game.snapshot())
    }

    /// Handle a ping — just returns pong.
    #[allow(dead_code)]
    pub fn handle_ping() -> SessionResponse {
        SessionResponse::single(ServerMessage::Pong(EmptyPayload {}))
    }

    /// Find a session ID for a player. Linear scan — fine for iter-0.
    #[allow(dead_code)]
    pub fn find_session_for_player(&self, player_id: &str) -> Option<String> {
        for (session_id, session) in &self.sessions {
            if session.player_ids.iter().any(|id| id == player_id) {
                return Some(session_id.clone());
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::content::RoomDefinition;
    use crate::protocol::Position;

    fn test_room_def() -> RoomDefinition {
        RoomDefinition {
            id: "test".to_string(),
            name: "Test Room".to_string(),
            width: 5,
            height: 3,
            description: None,
            tiles: vec![
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
                vec!["#".into(), ".".into(), ".".into(), ".".into(), "#".into()],
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
            ],
            spawn_points: vec![Position { x: 1, y: 1 }, Position { x: 3, y: 1 }],
            entities: vec![],
        }
    }

    #[test]
    fn test_create_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let resp = mgr.create_session("p1", "Alice", None);
        assert_eq!(resp.to_sender.len(), 1);
        match &resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => {
                assert_eq!(info.player_count, 1);
                assert_eq!(info.max_players, MAX_PLAYERS);
                assert_eq!(info.room_id, "test");
            }
            other => panic!("Expected SessionCreated, got {other:?}"),
        }
    }

    #[test]
    fn test_join_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let join_resp = mgr.join_session("p2", "Bob", &session_id);
        assert_eq!(join_resp.to_sender.len(), 1);
        match &join_resp.to_sender[0] {
            ServerMessage::SessionJoined(info) => {
                assert_eq!(info.player_count, 2);
                assert_eq!(info.session_id, session_id);
            }
            other => panic!("Expected SessionJoined, got {other:?}"),
        }
        // p1 should be notified
        assert_eq!(join_resp.to_others.len(), 1);
        assert_eq!(join_resp.to_others[0].0, "p1");
    }

    #[test]
    fn test_join_nonexistent_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let resp = mgr.join_session("p1", "Alice", "nonexistent");
        match &resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::SESSION_NOT_FOUND);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[test]
    fn test_leave_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        mgr.join_session("p2", "Bob", &session_id);
        let leave_resp = mgr.leave_session("p1", "Alice", &session_id);
        // p2 should be notified
        assert_eq!(leave_resp.to_others.len(), 1);
        assert_eq!(leave_resp.to_others[0].0, "p2");
    }

    #[test]
    fn test_leave_last_player_removes_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        mgr.leave_session("p1", "Alice", &session_id);
        assert!(mgr.get_state(&session_id).is_none());
    }

    #[test]
    fn test_handle_move() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let move_resp = mgr.handle_move("p1", &session_id, Direction::Right);
        assert_eq!(move_resp.to_sender.len(), 1);
        match &move_resp.to_sender[0] {
            ServerMessage::StateUpdate(state) => {
                let player = &state.players["p1"];
                // Started at (1,1), moved right to (2,1)
                assert_eq!(player.position, Position { x: 2, y: 1 });
                assert_eq!(state.tick, 1);
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
        }
    }

    #[test]
    fn test_handle_move_into_wall() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let move_resp = mgr.handle_move("p1", &session_id, Direction::Up);
        match &move_resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::INVALID_MOVE);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[test]
    fn test_ping() {
        let resp = SessionManager::handle_ping();
        assert_eq!(resp.to_sender.len(), 1);
        match &resp.to_sender[0] {
            ServerMessage::Pong(_) => {}
            other => panic!("Expected Pong, got {other:?}"),
        }
    }

    #[test]
    fn test_find_session_for_player() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        assert_eq!(
            mgr.find_session_for_player("p1"),
            Some(session_id)
        );
        assert_eq!(mgr.find_session_for_player("nobody"), None);
    }

    #[test]
    fn test_session_full() {
        let mut mgr = SessionManager::new(test_room_def());
        let create_resp = mgr.create_session("p1", "Alice", None);
        let session_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        mgr.join_session("p2", "Bob", &session_id);
        mgr.join_session("p3", "Carol", &session_id);
        mgr.join_session("p4", "Dave", &session_id);

        // 5th player should be rejected
        let resp = mgr.join_session("p5", "Eve", &session_id);
        match &resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::SESSION_FULL);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }
}
