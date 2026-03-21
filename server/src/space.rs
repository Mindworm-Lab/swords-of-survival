/// Space management — hub-and-spoke space model.
///
/// A `SpaceInstance` represents a single space context (hub or spoke). Each space
/// owns a `GameInstance` and tracks which players are currently in it. The
/// `SpaceRegistry` manages all active spaces and handles player transitions.
///
/// Hub spaces are persistent (created at startup, never destroyed).
/// Spoke spaces are ephemeral (created on demand, destroyed when empty).
use std::collections::HashMap;

use uuid::Uuid;

use crate::content::{self, RoomDefinition};
use crate::game::{GameInstance, MoveError, MAX_PLAYERS};
use crate::protocol::{
    error_codes, Direction, ErrorPayload, GameState, PlayerJoinedPayload,
    PlayerLeftPayload, ServerMessage, SessionInfo, SpaceEnteredPayload,
    SpaceLeftPayload, SpaceType,
};

/// A single space instance in the hub-and-spoke model.
#[derive(Debug)]
pub struct SpaceInstance {
    #[allow(dead_code)]
    pub id: String,
    pub space_type: SpaceType,
    pub game: GameInstance,
    /// Set of player IDs currently in this space.
    pub player_ids: Vec<String>,
}

impl SpaceInstance {
    /// Check if a player is in this space.
    pub fn contains_player(&self, player_id: &str) -> bool {
        self.player_ids.iter().any(|id| id == player_id)
    }
}

/// Result of a space operation: messages to send.
pub struct SpaceResponse {
    /// Messages to send to the requesting player.
    pub to_sender: Vec<ServerMessage>,
    /// Messages to broadcast to other players in the space.
    pub to_others: Vec<(String, ServerMessage)>,
}

impl SpaceResponse {
    fn error(code: &str, message: &str) -> Self {
        Self {
            to_sender: vec![ServerMessage::Error(ErrorPayload {
                code: code.to_string(),
                message: message.to_string(),
            })],
            to_others: vec![],
        }
    }

    #[allow(dead_code)]
    fn single(msg: ServerMessage) -> Self {
        Self {
            to_sender: vec![msg],
            to_others: vec![],
        }
    }

    fn empty() -> Self {
        Self {
            to_sender: vec![],
            to_others: vec![],
        }
    }
}

/// Manages all active spaces (hub and spoke).
#[derive(Debug)]
pub struct SpaceRegistry {
    spaces: HashMap<String, SpaceInstance>,
    /// The ID of the persistent hub space.
    pub hub_space_id: String,
    /// Default room definition for new spokes.
    default_room: RoomDefinition,
    /// Cached room definitions by ID.
    rooms: HashMap<String, RoomDefinition>,
}

/// Result of a space transition: messages for old space, new space, and the player.
pub struct TransitionResult {
    /// Messages to send to the transitioning player.
    pub to_sender: Vec<ServerMessage>,
    /// Messages to broadcast to players in the OLD space.
    pub to_old_space: Vec<(String, ServerMessage)>,
    /// Messages to broadcast to players in the NEW space.
    pub to_new_space: Vec<(String, ServerMessage)>,
}

impl SpaceRegistry {
    /// Create a new space registry with a persistent hub space.
    ///
    /// Attempts to load `hub_town` room; falls back to the provided default room.
    pub fn new(default_room: RoomDefinition) -> Self {
        let hub_room = content::load_room_by_id("hub_town").unwrap_or_else(|_| default_room.clone());

        let hub_id = "hub-main".to_string();
        let hub_game = GameInstance::new(hub_id.clone(), &hub_room)
            .expect("hub room must be valid");

        let hub_space = SpaceInstance {
            id: hub_id.clone(),
            space_type: SpaceType::Hub,
            game: hub_game,
            player_ids: Vec::new(),
        };

        let mut spaces = HashMap::new();
        spaces.insert(hub_id.clone(), hub_space);

        let mut rooms = HashMap::new();
        rooms.insert(default_room.id.clone(), default_room.clone());
        rooms.insert(hub_room.id.clone(), hub_room);

        Self {
            spaces,
            hub_space_id: hub_id,
            default_room,
            rooms,
        }
    }

    /// Create a new spoke space for a game session.
    /// Returns (space_id, SessionInfo-equivalent data).
    pub fn create_spoke(
        &mut self,
        player_id: &str,
        username: &str,
        room_id: Option<&str>,
    ) -> SpaceResponse {
        let room_def = match room_id {
            Some(id) => {
                if let Some(def) = self.rooms.get(id) {
                    def.clone()
                } else {
                    match content::load_room_by_id(id) {
                        Ok(def) => {
                            self.rooms.insert(def.id.clone(), def.clone());
                            def
                        }
                        Err(e) => {
                            return SpaceResponse::error(
                                error_codes::SESSION_NOT_FOUND,
                                &format!("Room not found: {e}"),
                            );
                        }
                    }
                }
            }
            None => self.default_room.clone(),
        };

        let space_id = Uuid::new_v4().to_string();
        let mut game = match GameInstance::new(space_id.clone(), &room_def) {
            Ok(g) => g,
            Err(e) => {
                return SpaceResponse::error(
                    error_codes::SESSION_NOT_FOUND,
                    &format!("Failed to create game: {e}"),
                );
            }
        };

        game.add_player(player_id.to_string(), username.to_string());

        let room_id_str = room_def.id.clone();
        let space = SpaceInstance {
            id: space_id.clone(),
            space_type: SpaceType::Spoke,
            game,
            player_ids: vec![player_id.to_string()],
        };

        let info = SessionInfo {
            session_id: space_id.clone(),
            player_count: 1,
            max_players: MAX_PLAYERS,
            room_id: room_id_str,
            player_id: player_id.to_string(),
        };

        self.spaces.insert(space_id.clone(), space);

        let mut msgs = vec![ServerMessage::SessionCreated(info)];
        msgs.push(ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id,
            space_type: SpaceType::Spoke,
            player_id: player_id.to_string(),
        }));

        SpaceResponse {
            to_sender: msgs,
            to_others: vec![],
        }
    }

    /// Join an existing space (spoke).
    pub fn join_space(
        &mut self,
        player_id: &str,
        username: &str,
        space_id: &str,
    ) -> SpaceResponse {
        let space = match self.spaces.get_mut(space_id) {
            Some(s) => s,
            None => {
                return SpaceResponse::error(
                    error_codes::SESSION_NOT_FOUND,
                    &format!("No space with ID '{space_id}'"),
                );
            }
        };

        if space.game.player_count() >= MAX_PLAYERS {
            return SpaceResponse::error(
                error_codes::SESSION_FULL,
                "Space has reached maximum players",
            );
        }

        space.game.add_player(player_id.to_string(), username.to_string());
        space.player_ids.push(player_id.to_string());

        let space_type = space.space_type;
        let info = SessionInfo {
            session_id: space_id.to_string(),
            player_count: space.game.player_count(),
            max_players: MAX_PLAYERS,
            room_id: space.game.room.id.clone(),
            player_id: player_id.to_string(),
        };

        let join_msg = ServerMessage::PlayerJoined(PlayerJoinedPayload {
            player_id: player_id.to_string(),
            username: username.to_string(),
        });

        let others: Vec<(String, ServerMessage)> = space
            .player_ids
            .iter()
            .filter(|id| id.as_str() != player_id)
            .map(|id| (id.clone(), join_msg.clone()))
            .collect();

        let mut sender_msgs = vec![ServerMessage::SessionJoined(info)];
        sender_msgs.push(ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: space_id.to_string(),
            space_type,
            player_id: player_id.to_string(),
        }));

        SpaceResponse {
            to_sender: sender_msgs,
            to_others: others,
        }
    }

    /// Remove a player from a space.
    pub fn leave_space(
        &mut self,
        player_id: &str,
        username: &str,
        space_id: &str,
    ) -> SpaceResponse {
        let space = match self.spaces.get_mut(space_id) {
            Some(s) => s,
            None => {
                return SpaceResponse::error(
                    error_codes::NOT_IN_SESSION,
                    "Not in a space",
                );
            }
        };

        space.game.remove_player(player_id);
        space.player_ids.retain(|id| id != player_id);

        let leave_msg = ServerMessage::PlayerLeft(PlayerLeftPayload {
            player_id: player_id.to_string(),
            username: username.to_string(),
        });

        let others: Vec<(String, ServerMessage)> = space
            .player_ids
            .iter()
            .map(|id| (id.clone(), leave_msg.clone()))
            .collect();

        let space_left_msg = ServerMessage::SpaceLeft(SpaceLeftPayload {
            space_id: space_id.to_string(),
            player_id: player_id.to_string(),
        });

        // Clean up empty spoke spaces (hub is persistent)
        let is_spoke_empty =
            space.player_ids.is_empty() && space.space_type == SpaceType::Spoke;
        if is_spoke_empty {
            self.spaces.remove(space_id);
        }

        SpaceResponse {
            to_sender: vec![space_left_msg],
            to_others: others,
        }
    }

    /// Handle a move within a space.
    pub fn handle_move(
        &mut self,
        player_id: &str,
        space_id: &str,
        direction: Direction,
    ) -> SpaceResponse {
        let space = match self.spaces.get_mut(space_id) {
            Some(s) => s,
            None => {
                return SpaceResponse::error(
                    error_codes::NOT_IN_SESSION,
                    "Not in a space",
                );
            }
        };

        match space.game.move_player(player_id, direction) {
            Ok(_new_pos) => {
                space.game.advance_tick();
                let state = space.game.snapshot();
                let update = ServerMessage::StateUpdate(state);

                let others: Vec<(String, ServerMessage)> = space
                    .player_ids
                    .iter()
                    .filter(|id| id.as_str() != player_id)
                    .map(|id| (id.clone(), update.clone()))
                    .collect();

                SpaceResponse {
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
                SpaceResponse::error(error_codes::INVALID_MOVE, msg)
            }
        }
    }

    /// Transition a player from one space to another.
    pub fn transition_player(
        &mut self,
        player_id: &str,
        username: &str,
        from_space_id: &str,
        to_space_id: &str,
    ) -> TransitionResult {
        // Validate target exists
        if !self.spaces.contains_key(to_space_id) {
            return TransitionResult {
                to_sender: vec![ServerMessage::Error(ErrorPayload {
                    code: error_codes::SPACE_NOT_FOUND.to_string(),
                    message: format!("Target space '{to_space_id}' not found"),
                })],
                to_old_space: vec![],
                to_new_space: vec![],
            };
        }

        // Check target capacity
        {
            let target = self.spaces.get(to_space_id).expect("checked above");
            if target.game.player_count() >= MAX_PLAYERS {
                return TransitionResult {
                    to_sender: vec![ServerMessage::Error(ErrorPayload {
                        code: error_codes::SESSION_FULL.to_string(),
                        message: "Target space is full".to_string(),
                    })],
                    to_old_space: vec![],
                    to_new_space: vec![],
                };
            }
        }

        // Remove from old space
        let leave_resp = self.leave_space(player_id, username, from_space_id);

        // Add to new space
        let space = self.spaces.get_mut(to_space_id).expect("validated above");
        space.game.add_player(player_id.to_string(), username.to_string());
        space.player_ids.push(player_id.to_string());

        let new_space_type = space.space_type;

        let join_msg = ServerMessage::PlayerJoined(PlayerJoinedPayload {
            player_id: player_id.to_string(),
            username: username.to_string(),
        });

        let to_new_space: Vec<(String, ServerMessage)> = space
            .player_ids
            .iter()
            .filter(|id| id.as_str() != player_id)
            .map(|id| (id.clone(), join_msg.clone()))
            .collect();

        let entered_msg = ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: to_space_id.to_string(),
            space_type: new_space_type,
            player_id: player_id.to_string(),
        });

        // Sender gets: space_left (from leave_space) + space_entered
        let mut to_sender = leave_resp.to_sender;
        to_sender.push(entered_msg);

        TransitionResult {
            to_sender,
            to_old_space: leave_resp.to_others,
            to_new_space,
        }
    }

    /// Get the current game state for a space.
    pub fn get_state(&self, space_id: &str) -> Option<GameState> {
        self.spaces.get(space_id).map(|s| s.game.snapshot())
    }

    /// Find which space a player is in. Linear scan — fine for iter-0.
    pub fn find_space_for_player(&self, player_id: &str) -> Option<String> {
        for (space_id, space) in &self.spaces {
            if space.contains_player(player_id) {
                return Some(space_id.clone());
            }
        }
        None
    }

    /// Get a space by ID.
    #[allow(dead_code)]
    pub fn get_space(&self, space_id: &str) -> Option<&SpaceInstance> {
        self.spaces.get(space_id)
    }

    /// Add a player to the hub space.
    #[allow(dead_code)]
    pub fn enter_hub(
        &mut self,
        player_id: &str,
        username: &str,
    ) -> SpaceResponse {
        let hub_id = self.hub_space_id.clone();
        let space = match self.spaces.get_mut(&hub_id) {
            Some(s) => s,
            None => {
                return SpaceResponse::error(
                    error_codes::SPACE_NOT_FOUND,
                    "Hub space not found",
                );
            }
        };

        space.game.add_player(player_id.to_string(), username.to_string());
        space.player_ids.push(player_id.to_string());

        SpaceResponse::single(ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: hub_id,
            space_type: SpaceType::Hub,
            player_id: player_id.to_string(),
        }))
    }

    /// Handle ping — returns pong. Stateless convenience.
    #[allow(dead_code)]
    pub fn handle_ping() -> SpaceResponse {
        SpaceResponse::single(ServerMessage::Pong(crate::protocol::EmptyPayload {}))
    }

    /// Get an empty response.
    #[allow(dead_code)]
    pub fn empty_response() -> SpaceResponse {
        SpaceResponse::empty()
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
            space_type: None,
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
    fn test_hub_created_on_init() {
        let registry = SpaceRegistry::new(test_room_def());
        let hub = registry.get_space(&registry.hub_space_id).unwrap();
        assert_eq!(hub.space_type, SpaceType::Hub);
        assert!(hub.player_ids.is_empty());
    }

    #[test]
    fn test_enter_hub() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.enter_hub("p1", "Alice");
        assert_eq!(resp.to_sender.len(), 1);
        match &resp.to_sender[0] {
            ServerMessage::SpaceEntered(payload) => {
                assert_eq!(payload.space_id, registry.hub_space_id);
                assert_eq!(payload.space_type, SpaceType::Hub);
                assert_eq!(payload.player_id, "p1");
            }
            other => panic!("Expected SpaceEntered, got {other:?}"),
        }

        let hub = registry.get_space(&registry.hub_space_id).unwrap();
        assert!(hub.contains_player("p1"));
    }

    #[test]
    fn test_create_spoke() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.create_spoke("p1", "Alice", None);
        assert_eq!(resp.to_sender.len(), 2);
        match &resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => {
                assert_eq!(info.player_count, 1);
                assert_eq!(info.max_players, MAX_PLAYERS);
                assert_eq!(info.room_id, "test");
                assert_eq!(info.player_id, "p1");
            }
            other => panic!("Expected SessionCreated, got {other:?}"),
        }
        match &resp.to_sender[1] {
            ServerMessage::SpaceEntered(payload) => {
                assert_eq!(payload.space_type, SpaceType::Spoke);
                assert_eq!(payload.player_id, "p1");
            }
            other => panic!("Expected SpaceEntered, got {other:?}"),
        }
    }

    #[test]
    fn test_join_space() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let join_resp = registry.join_space("p2", "Bob", &space_id);
        assert_eq!(join_resp.to_sender.len(), 2);
        match &join_resp.to_sender[0] {
            ServerMessage::SessionJoined(info) => {
                assert_eq!(info.player_count, 2);
                assert_eq!(info.player_id, "p2");
            }
            other => panic!("Expected SessionJoined, got {other:?}"),
        }
        match &join_resp.to_sender[1] {
            ServerMessage::SpaceEntered(payload) => {
                assert_eq!(payload.player_id, "p2");
            }
            other => panic!("Expected SpaceEntered, got {other:?}"),
        }
        // p1 should be notified
        assert_eq!(join_resp.to_others.len(), 1);
        assert_eq!(join_resp.to_others[0].0, "p1");
    }

    #[test]
    fn test_join_nonexistent_space() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.join_space("p1", "Alice", "nonexistent");
        match &resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::SESSION_NOT_FOUND);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[test]
    fn test_leave_space() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };
        registry.join_space("p2", "Bob", &space_id);

        let leave_resp = registry.leave_space("p1", "Alice", &space_id);
        // Sender gets SpaceLeft
        assert_eq!(leave_resp.to_sender.len(), 1);
        match &leave_resp.to_sender[0] {
            ServerMessage::SpaceLeft(payload) => {
                assert_eq!(payload.player_id, "p1");
                assert_eq!(payload.space_id, space_id);
            }
            other => panic!("Expected SpaceLeft, got {other:?}"),
        }
        // p2 notified of leave
        assert_eq!(leave_resp.to_others.len(), 1);
        assert_eq!(leave_resp.to_others[0].0, "p2");
    }

    #[test]
    fn test_leave_last_player_removes_spoke() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        registry.leave_space("p1", "Alice", &space_id);
        assert!(registry.get_state(&space_id).is_none());
    }

    #[test]
    fn test_hub_persists_when_empty() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let hub_id = registry.hub_space_id.clone();
        registry.enter_hub("p1", "Alice");
        registry.leave_space("p1", "Alice", &hub_id);

        // Hub should still exist
        assert!(registry.get_space(&hub_id).is_some());
    }

    #[test]
    fn test_handle_move() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let move_resp = registry.handle_move("p1", &space_id, Direction::Right);
        assert_eq!(move_resp.to_sender.len(), 1);
        match &move_resp.to_sender[0] {
            ServerMessage::StateUpdate(state) => {
                let player = &state.players["p1"];
                assert_eq!(player.position, Position { x: 2, y: 1 });
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
        }
    }

    #[test]
    fn test_transition_player() {
        let mut registry = SpaceRegistry::new(test_room_def());

        // Create a spoke
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let spoke_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let hub_id = registry.hub_space_id.clone();

        // Transition p1 from spoke to hub
        let result = registry.transition_player("p1", "Alice", &spoke_id, &hub_id);

        // Sender should get SpaceLeft + SpaceEntered
        assert!(result.to_sender.len() >= 2);
        let has_left = result.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceLeft(_)));
        let has_entered = result.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_)));
        assert!(has_left, "Should have SpaceLeft message");
        assert!(has_entered, "Should have SpaceEntered message");

        // Player should now be in hub
        let hub = registry.get_space(&hub_id).unwrap();
        assert!(hub.contains_player("p1"));

        // Spoke should be cleaned up (was empty)
        assert!(registry.get_space(&spoke_id).is_none());
    }

    #[test]
    fn test_transition_to_nonexistent_space() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let hub_id = registry.hub_space_id.clone();
        registry.enter_hub("p1", "Alice");

        let result = registry.transition_player("p1", "Alice", &hub_id, "nonexistent");
        match &result.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::SPACE_NOT_FOUND);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[test]
    fn test_find_space_for_player() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        assert_eq!(
            registry.find_space_for_player("p1"),
            Some(space_id)
        );
        assert_eq!(registry.find_space_for_player("nobody"), None);
    }

    #[test]
    fn test_space_full() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        registry.join_space("p2", "Bob", &space_id);
        registry.join_space("p3", "Carol", &space_id);
        registry.join_space("p4", "Dave", &space_id);

        let resp = registry.join_space("p5", "Eve", &space_id);
        match &resp.to_sender[0] {
            ServerMessage::Error(e) => {
                assert_eq!(e.code, error_codes::SESSION_FULL);
            }
            other => panic!("Expected Error, got {other:?}"),
        }
    }

    #[test]
    fn test_handle_ping() {
        let resp = SpaceRegistry::handle_ping();
        assert_eq!(resp.to_sender.len(), 1);
        match &resp.to_sender[0] {
            ServerMessage::Pong(_) => {}
            other => panic!("Expected Pong, got {other:?}"),
        }
    }
}
