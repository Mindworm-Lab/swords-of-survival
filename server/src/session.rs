/// Session management — backward-compatible facade over the space model.
///
/// The `SessionManager` provides the original iter-0 API surface (create_session,
/// join_session, leave_session, handle_move, etc.) while delegating internally to
/// the `SpaceRegistry` and `PlayerRegistry`. This preserves backward compatibility
/// for existing WebSocket message handlers in main.rs.
///
/// "Session" in this layer maps to a spoke space. The hub space is managed
/// directly via the SpaceRegistry.
use crate::content::RoomDefinition;
use crate::protocol::{
    error_codes, Direction, EmptyPayload, ErrorPayload, GameState,
    ServerMessage,
};
use crate::space::{SpaceRegistry, SpaceResponse};

/// Tracks which session a connected player is in.
///
/// Kept for backward compatibility with main.rs connection tracking.
#[derive(Debug, Clone)]
pub struct PlayerConnection {
    #[allow(dead_code)]
    pub player_id: String,
    pub username: String,
    pub session_id: Option<String>,
}

/// Result of processing a client command: messages to send back.
pub struct SessionResponse {
    /// Messages to send to the requesting player.
    pub to_sender: Vec<ServerMessage>,
    /// Messages to broadcast to all OTHER players in the session.
    pub to_others: Vec<(String, ServerMessage)>,
    /// If a space transition was triggered (e.g. stepping on an exit),
    /// this contains the new space ID so the caller can update tracking.
    pub new_space_id: Option<String>,
}

impl SessionResponse {
    fn error(code: &str, message: &str) -> Self {
        Self {
            to_sender: vec![ServerMessage::Error(ErrorPayload {
                code: code.to_string(),
                message: message.to_string(),
            })],
            to_others: vec![],
            new_space_id: None,
        }
    }

    fn single(msg: ServerMessage) -> Self {
        Self {
            to_sender: vec![msg],
            to_others: vec![],
            new_space_id: None,
        }
    }
}

impl From<SpaceResponse> for SessionResponse {
    fn from(resp: SpaceResponse) -> Self {
        SessionResponse {
            to_sender: resp.to_sender,
            to_others: resp.to_others,
            new_space_id: resp.new_space_id,
        }
    }
}

/// Manages all active game sessions, delegating to the space model.
///
/// "Sessions" in the original API map to spoke spaces in the new model.
#[derive(Debug)]
pub struct SessionManager {
    /// The underlying space registry that owns all game state.
    pub space_registry: SpaceRegistry,
}

impl SessionManager {
    /// Create a new session manager, loading the default room.
    pub fn new(default_room: RoomDefinition) -> Self {
        Self {
            space_registry: SpaceRegistry::new(default_room),
        }
    }

    /// Create a new game session (creates a spoke space).
    pub fn create_session(
        &mut self,
        player_id: &str,
        username: &str,
        room_id: Option<&str>,
    ) -> SessionResponse {
        self.space_registry
            .create_spoke(player_id, username, room_id)
            .into()
    }

    /// Join an existing session (joins a spoke space).
    pub fn join_session(
        &mut self,
        player_id: &str,
        username: &str,
        session_id: &str,
    ) -> SessionResponse {
        self.space_registry
            .join_space(player_id, username, session_id)
            .into()
    }

    /// Leave a session (leaves a spoke space).
    pub fn leave_session(
        &mut self,
        player_id: &str,
        username: &str,
        session_id: &str,
    ) -> SessionResponse {
        self.space_registry
            .leave_space(player_id, username, session_id)
            .into()
    }

    /// Process a move command.
    pub fn handle_move(
        &mut self,
        player_id: &str,
        session_id: &str,
        direction: Direction,
    ) -> SessionResponse {
        self.space_registry
            .handle_move(player_id, session_id, direction)
            .into()
    }

    /// Get the current game state for a session.
    #[allow(dead_code)]
    pub fn get_state(&self, session_id: &str) -> Option<GameState> {
        self.space_registry.get_state(session_id)
    }

    /// Handle a ping — just returns pong.
    #[allow(dead_code)]
    pub fn handle_ping() -> SessionResponse {
        SessionResponse::single(ServerMessage::Pong(EmptyPayload {}))
    }

    /// Find a session ID for a player. Delegates to space registry.
    #[allow(dead_code)]
    pub fn find_session_for_player(&self, player_id: &str) -> Option<String> {
        self.space_registry.find_space_for_player(player_id)
    }

    /// Handle a space transition request.
    pub fn handle_space_transition(
        &mut self,
        player_id: &str,
        username: &str,
        from_space_id: &str,
        target_space_id: &str,
    ) -> SessionResponse {
        if from_space_id == target_space_id {
            return SessionResponse::error(
                error_codes::ALREADY_IN_SPACE,
                "Already in that space",
            );
        }

        let result = self.space_registry.transition_player(
            player_id,
            username,
            from_space_id,
            target_space_id,
        );

        // Merge transition result into session response format.
        // to_old_space and to_new_space both go into to_others.
        let mut to_others = result.to_old_space;
        to_others.extend(result.to_new_space);

        SessionResponse {
            to_sender: result.to_sender,
            to_others,
            new_space_id: None,
        }
    }

    /// Get the hub space ID.
    pub fn hub_space_id(&self) -> &str {
        &self.space_registry.hub_space_id
    }

    /// Enter the hub space.
    #[allow(dead_code)]
    pub fn enter_hub(
        &mut self,
        player_id: &str,
        username: &str,
    ) -> SessionResponse {
        self.space_registry
            .enter_hub(player_id, username)
            .into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::content::RoomDefinition;
    use crate::game::MAX_PLAYERS;
    use crate::protocol::Position;

    fn test_room_def() -> RoomDefinition {
        RoomDefinition {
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
            spawn_points: vec![Position { x: 1, y: 1 }, Position { x: 3, y: 1 }],
            entities: vec![],
            exits: vec![],
        }
    }

    #[test]
    fn test_create_session() {
        let mut mgr = SessionManager::new(test_room_def());
        let resp = mgr.create_session("p1", "Alice", None);
        // SessionCreated + SpaceEntered
        assert!(resp.to_sender.len() >= 1);
        match &resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => {
                assert_eq!(info.player_count, 1);
                assert_eq!(info.max_players, MAX_PLAYERS);
                assert_eq!(info.room_id, "test");
                assert_eq!(info.player_id, "p1");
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
        assert!(join_resp.to_sender.len() >= 1);
        match &join_resp.to_sender[0] {
            ServerMessage::SessionJoined(info) => {
                assert_eq!(info.player_count, 2);
                assert_eq!(info.session_id, session_id);
                assert_eq!(info.player_id, "p2");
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

    // ─── Space transition tests ──────────────────────────────────────────────

    #[test]
    fn test_hub_space_exists() {
        let mgr = SessionManager::new(test_room_def());
        assert!(!mgr.hub_space_id().is_empty());
    }

    #[test]
    fn test_enter_hub() {
        let mut mgr = SessionManager::new(test_room_def());
        let resp = mgr.enter_hub("p1", "Alice");
        assert_eq!(resp.to_sender.len(), 2);
        match &resp.to_sender[0] {
            ServerMessage::SpaceEntered(payload) => {
                assert_eq!(payload.player_id, "p1");
            }
            other => panic!("Expected SpaceEntered, got {other:?}"),
        }
        match &resp.to_sender[1] {
            ServerMessage::StateUpdate(state) => {
                assert!(state.players.contains_key("p1"), "Player should be in state");
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
        }
    }

    #[test]
    fn test_space_transition_spoke_to_hub() {
        let mut mgr = SessionManager::new(test_room_def());

        // Create a spoke
        let create_resp = mgr.create_session("p1", "Alice", None);
        let spoke_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let hub_id = mgr.hub_space_id().to_string();
        let resp = mgr.handle_space_transition("p1", "Alice", &spoke_id, &hub_id);

        // Should have SpaceLeft + SpaceEntered
        let has_left = resp.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceLeft(_)));
        let has_entered = resp.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_)));
        assert!(has_left, "Should have SpaceLeft");
        assert!(has_entered, "Should have SpaceEntered");
    }

    #[test]
    fn test_space_transition_same_space() {
        let mut mgr = SessionManager::new(test_room_def());
        let hub_id = mgr.hub_space_id().to_string();
        mgr.enter_hub("p1", "Alice");

        let resp = mgr.handle_space_transition("p1", "Alice", &hub_id, &hub_id);
        match &resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::ALREADY_IN_SPACE);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }
}
