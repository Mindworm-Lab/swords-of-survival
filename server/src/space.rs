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
    error_codes, Direction, ErrorPayload, ExitType, GameState, PlayerJoinedPayload,
    PlayerLeftPayload, Position, ServerMessage, SessionInfo, SpaceEnteredPayload,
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
    /// If a space transition was triggered (e.g. stepping on an exit),
    /// this contains the new space ID so the caller can update tracking.
    pub new_space_id: Option<String>,
}

impl SpaceResponse {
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

    #[allow(dead_code)]
    fn single(msg: ServerMessage) -> Self {
        Self {
            to_sender: vec![msg],
            to_others: vec![],
            new_space_id: None,
        }
    }

    fn empty() -> Self {
        Self {
            to_sender: vec![],
            to_others: vec![],
            new_space_id: None,
        }
    }
}

/// All hub room IDs to load on startup.
const HUB_ROOM_IDS: &[&str] = &[
    "towne_square",
    "harbor_district",
    "northern_forest",
    "eastern_quarry",
    "southern_farmlands",
    "western_swamplands",
    "mountain_pass",
];

/// Manages all active spaces (hub and spoke).
#[derive(Debug)]
pub struct SpaceRegistry {
    spaces: HashMap<String, SpaceInstance>,
    /// The ID of the default hub space (towne_square).
    pub hub_space_id: String,
    /// Default room definition for new spokes.
    default_room: RoomDefinition,
    /// Cached room definitions by ID.
    rooms: HashMap<String, RoomDefinition>,
    /// Maps room_id (e.g. "towne_square") to hub space_id (e.g. "hub-towne_square").
    hub_room_to_space: HashMap<String, String>,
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
    /// Create a new space registry with persistent hub spaces.
    ///
    /// Attempts to load all hub rooms from content. Falls back to a single hub
    /// using the provided default room if no hub rooms can be loaded.
    pub fn new(default_room: RoomDefinition) -> Self {
        let mut spaces = HashMap::new();
        let mut rooms = HashMap::new();
        let mut hub_room_to_space = HashMap::new();

        rooms.insert(default_room.id.clone(), default_room.clone());

        // Load all hub rooms from content.
        for &room_id in HUB_ROOM_IDS {
            match content::load_room_by_id(room_id) {
                Ok(room_def) => {
                    let space_id = format!("hub-{room_id}");
                    match GameInstance::new(space_id.clone(), &room_def) {
                        Ok(game) => {
                            let space = SpaceInstance {
                                id: space_id.clone(),
                                space_type: SpaceType::Hub,
                                game,
                                player_ids: Vec::new(),
                            };
                            spaces.insert(space_id.clone(), space);
                            hub_room_to_space.insert(room_id.to_string(), space_id);
                            rooms.insert(room_def.id.clone(), room_def);
                        }
                        Err(e) => {
                            log::warn!("Failed to create game for hub room '{room_id}': {e}");
                        }
                    }
                }
                Err(e) => {
                    log::warn!("Failed to load hub room '{room_id}': {e}");
                }
            }
        }

        // Determine the default hub space ID.
        let hub_space_id = if let Some(ts_id) = hub_room_to_space.get("towne_square") {
            ts_id.clone()
        } else if !spaces.is_empty() {
            // Use the first successfully loaded hub space.
            spaces.keys().next().expect("spaces non-empty").clone()
        } else {
            // Fallback: create a single hub from the default room.
            log::warn!("No hub rooms loaded from content; using default room as hub");
            let hub_id = "hub-main".to_string();
            let game = GameInstance::new(hub_id.clone(), &default_room)
                .expect("default room must be valid");
            let space = SpaceInstance {
                id: hub_id.clone(),
                space_type: SpaceType::Hub,
                game,
                player_ids: Vec::new(),
            };
            spaces.insert(hub_id.clone(), space);
            hub_room_to_space.insert(default_room.id.clone(), hub_id.clone());
            hub_id
        };

        Self {
            spaces,
            hub_space_id,
            default_room,
            rooms,
            hub_room_to_space,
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
            space_id: space_id.clone(),
            space_type: SpaceType::Spoke,
            player_id: player_id.to_string(),
        }));

        // Send initial state so the client can render immediately.
        let snapshot = self.spaces.get(&space_id).expect("just inserted").game.snapshot();
        msgs.push(ServerMessage::StateUpdate(snapshot));

        SpaceResponse {
            to_sender: msgs,
            to_others: vec![],
            new_space_id: None,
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

        // Send initial state so the client can render immediately.
        sender_msgs.push(ServerMessage::StateUpdate(space.game.snapshot()));

        SpaceResponse {
            to_sender: sender_msgs,
            to_others: others,
            new_space_id: None,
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
            new_space_id: None,
        }
    }

    /// Handle a move within a space.
    ///
    /// After a successful move, checks whether the player's new position is on
    /// an exit tile. If so:
    /// - **hub_connection**: auto-transitions the player to the target hub space.
    /// - **spoke_entrance**: creates a new spoke space and transitions the player in.
    ///
    /// When a transition occurs, `SpaceResponse.new_space_id` is set so the caller
    /// can update session/connection tracking.
    pub fn handle_move(
        &mut self,
        player_id: &str,
        space_id: &str,
        direction: Direction,
    ) -> SpaceResponse {
        // We need the username for potential transitions, grab it before mutable borrow.
        let username = {
            let space = match self.spaces.get(space_id) {
                Some(s) => s,
                None => {
                    return SpaceResponse::error(
                        error_codes::NOT_IN_SESSION,
                        "Not in a space",
                    );
                }
            };
            space
                .game
                .players
                .get(player_id)
                .map(|p| p.username.clone())
                .unwrap_or_default()
        };

        let space = match self.spaces.get_mut(space_id) {
            Some(s) => s,
            None => {
                return SpaceResponse::error(
                    error_codes::NOT_IN_SESSION,
                    "Not in a space",
                );
            }
        };

        let new_pos = match space.game.move_player(player_id, direction) {
            Ok(pos) => pos,
            Err(e) => {
                let msg = match e {
                    MoveError::PlayerNotFound => "Player not found in game",
                    MoveError::OutOfBounds => "Move would go out of bounds",
                    MoveError::NotWalkable => "Can't walk through that tile",
                };
                return SpaceResponse::error(error_codes::INVALID_MOVE, msg);
            }
        };

        space.game.advance_tick();

        // Check if the new position is on an exit tile.
        let exit_match = space
            .game
            .room
            .exits
            .iter()
            .find(|e| e.position.x == new_pos.x && e.position.y == new_pos.y)
            .cloned();

        if let Some(exit) = exit_match {
            return self.handle_exit_transition(
                player_id,
                &username,
                space_id,
                &exit,
            );
        }

        // Normal move — no exit triggered.
        let space = self.spaces.get(space_id).expect("space must exist");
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
            new_space_id: None,
        }
    }

    /// Handle a player stepping on an exit tile.
    ///
    /// For hub_connection exits: transitions the player to the target hub space.
    /// For spoke_entrance exits: creates a new spoke and transitions the player in.
    fn handle_exit_transition(
        &mut self,
        player_id: &str,
        username: &str,
        from_space_id: &str,
        exit: &crate::protocol::RoomExit,
    ) -> SpaceResponse {
        match exit.exit_type {
            ExitType::HubConnection => {
                let target_space_id = match self.hub_room_to_space.get(&exit.target_room_id) {
                    Some(id) => id.clone(),
                    None => {
                        // Target hub room not loaded — return normal move response.
                        log::warn!(
                            "Exit target room '{}' has no hub space; ignoring transition",
                            exit.target_room_id
                        );
                        let space = self.spaces.get(from_space_id).expect("space must exist");
                        let update = ServerMessage::StateUpdate(space.game.snapshot());
                        let others: Vec<(String, ServerMessage)> = space
                            .player_ids
                            .iter()
                            .filter(|id| id.as_str() != player_id)
                            .map(|id| (id.clone(), update.clone()))
                            .collect();
                        return SpaceResponse {
                            to_sender: vec![update],
                            to_others: others,
                            new_space_id: None,
                        };
                    }
                };

                // Find spawn position in target room.
                let spawn_pos = self.find_target_spawn(
                    &target_space_id,
                    exit.target_spawn_id.as_deref(),
                );

                let result = self.transition_player(
                    player_id,
                    username,
                    from_space_id,
                    &target_space_id,
                );

                // Place the player at the exit's target spawn point.
                if let Some(pos) = spawn_pos {
                    if let Some(space) = self.spaces.get_mut(&target_space_id) {
                        if let Some(player) = space.game.players.get_mut(player_id) {
                            player.position = pos;
                        }
                    }
                }

                // Build response: merge transition result into SpaceResponse format.
                let mut to_others = result.to_old_space;
                to_others.extend(result.to_new_space);

                // Re-snapshot after position adjustment so client gets correct position.
                let mut to_sender = result.to_sender;
                if let Some(space) = self.spaces.get(&target_space_id) {
                    // Replace the StateUpdate with the corrected snapshot.
                    if let Some(idx) = to_sender.iter().position(|m| matches!(m, ServerMessage::StateUpdate(_))) {
                        to_sender[idx] = ServerMessage::StateUpdate(space.game.snapshot());
                    }
                }

                SpaceResponse {
                    to_sender,
                    to_others,
                    new_space_id: Some(target_space_id),
                }
            }
            ExitType::SpokeEntrance => {
                // Create a new spoke from the exit's target room.
                let spoke_resp = self.create_spoke(
                    player_id,
                    username,
                    Some(&exit.target_room_id),
                );

                // If spoke creation failed, just return the error.
                if spoke_resp.to_sender.iter().any(|m| matches!(m, ServerMessage::Error(_))) {
                    return spoke_resp;
                }

                // Extract the new spoke space ID.
                let new_spoke_id = spoke_resp.to_sender.iter().find_map(|m| {
                    if let ServerMessage::SessionCreated(info) = m {
                        Some(info.session_id.clone())
                    } else {
                        None
                    }
                });

                // Leave the old space (create_spoke doesn't remove from old space).
                let leave_resp = self.leave_space(player_id, username, from_space_id);

                // Combine: leave old + spoke creation messages.
                let mut to_sender = leave_resp.to_sender;
                to_sender.extend(spoke_resp.to_sender);

                SpaceResponse {
                    to_sender,
                    to_others: leave_resp.to_others,
                    new_space_id: new_spoke_id,
                }
            }
        }
    }

    /// Find the spawn position for a target space, optionally by spawn ID.
    ///
    /// Currently spawn points don't have IDs, so `target_spawn_id` is reserved
    /// for future use. Falls back to the first spawn point in the room definition.
    fn find_target_spawn(
        &self,
        target_space_id: &str,
        _target_spawn_id: Option<&str>,
    ) -> Option<Position> {
        let space = self.spaces.get(target_space_id)?;
        let room_id = &space.game.room.id;
        if let Some(room_def) = self.rooms.get(room_id) {
            room_def.spawn_points.first().copied()
        } else {
            // Fallback: center of the room.
            Some(Position {
                x: space.game.room.width as i32 / 2,
                y: space.game.room.height as i32 / 2,
            })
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

        // Sender gets: space_left (from leave_space) + space_entered + state_update
        let mut to_sender = leave_resp.to_sender;
        to_sender.push(entered_msg);

        // Send initial state for the new space so the client can render immediately.
        let snapshot = self.spaces.get(to_space_id).expect("validated above").game.snapshot();
        to_sender.push(ServerMessage::StateUpdate(snapshot));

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

        let entered_msg = ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: hub_id.clone(),
            space_type: SpaceType::Hub,
            player_id: player_id.to_string(),
        });

        // Send initial state so the client can render immediately.
        let snapshot = self.spaces.get(&hub_id).expect("hub must exist").game.snapshot();

        SpaceResponse {
            to_sender: vec![entered_msg, ServerMessage::StateUpdate(snapshot)],
            to_others: vec![],
            new_space_id: None,
        }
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
            exits: vec![],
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
        assert_eq!(resp.to_sender.len(), 2);
        match &resp.to_sender[0] {
            ServerMessage::SpaceEntered(payload) => {
                assert_eq!(payload.space_id, registry.hub_space_id);
                assert_eq!(payload.space_type, SpaceType::Hub);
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

        let hub = registry.get_space(&registry.hub_space_id).unwrap();
        assert!(hub.contains_player("p1"));
    }

    #[test]
    fn test_create_spoke() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.create_spoke("p1", "Alice", None);
        assert_eq!(resp.to_sender.len(), 3);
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
        match &resp.to_sender[2] {
            ServerMessage::StateUpdate(state) => {
                assert!(state.players.contains_key("p1"), "Creator should be in state");
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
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
        assert_eq!(join_resp.to_sender.len(), 3);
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
        match &join_resp.to_sender[2] {
            ServerMessage::StateUpdate(state) => {
                assert!(state.players.contains_key("p1"), "Existing player should be in state");
                assert!(state.players.contains_key("p2"), "Joining player should be in state");
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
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

        // Sender should get SpaceLeft + SpaceEntered + StateUpdate
        assert!(result.to_sender.len() >= 3);
        let has_left = result.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceLeft(_)));
        let has_entered = result.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_)));
        let has_state = result.to_sender.iter().any(|m| matches!(m, ServerMessage::StateUpdate(_)));
        assert!(has_left, "Should have SpaceLeft message");
        assert!(has_entered, "Should have SpaceEntered message");
        assert!(has_state, "Should have StateUpdate message");

        // StateUpdate should contain the transitioned player
        let state_msg = result.to_sender.iter().find(|m| matches!(m, ServerMessage::StateUpdate(_))).unwrap();
        match state_msg {
            ServerMessage::StateUpdate(state) => {
                assert!(state.players.contains_key("p1"), "Transitioned player should be in new space state");
            }
            _ => unreachable!(),
        }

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

    #[test]
    fn test_create_spoke_state_update_has_room_tiles() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.create_spoke("p1", "Alice", None);
        let state = match &resp.to_sender[2] {
            ServerMessage::StateUpdate(s) => s,
            other => panic!("Expected StateUpdate at index 2, got {other:?}"),
        };
        // Room should have the test dimensions
        assert_eq!(state.room.width, 5);
        assert_eq!(state.room.height, 3);
        // Tiles should be populated
        assert_eq!(state.room.tiles.len(), 3);
        assert_eq!(state.room.tiles[0].len(), 5);
    }

    #[test]
    fn test_enter_hub_state_update_has_player_position() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let resp = registry.enter_hub("p1", "Alice");
        let state = match &resp.to_sender[1] {
            ServerMessage::StateUpdate(s) => s,
            other => panic!("Expected StateUpdate at index 1, got {other:?}"),
        };
        let player = &state.players["p1"];
        // Player should have a valid position (at one of the room's spawn points)
        assert!(player.position.x > 0 || player.position.y > 0, "Player should have a spawn position");
    }

    #[test]
    fn test_join_space_state_update_includes_both_players() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let space_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };

        let join_resp = registry.join_space("p2", "Bob", &space_id);
        let state = match &join_resp.to_sender[2] {
            ServerMessage::StateUpdate(s) => s,
            other => panic!("Expected StateUpdate at index 2, got {other:?}"),
        };
        assert_eq!(state.players.len(), 2);
        assert!(state.players.contains_key("p1"));
        assert!(state.players.contains_key("p2"));
    }

    #[test]
    fn test_transition_player_state_update_is_from_new_space() {
        let mut registry = SpaceRegistry::new(test_room_def());
        let create_resp = registry.create_spoke("p1", "Alice", None);
        let spoke_id = match &create_resp.to_sender[0] {
            ServerMessage::SessionCreated(info) => info.session_id.clone(),
            _ => panic!("Expected SessionCreated"),
        };
        let hub_id = registry.hub_space_id.clone();

        let result = registry.transition_player("p1", "Alice", &spoke_id, &hub_id);
        let state = result
            .to_sender
            .iter()
            .find_map(|m| match m {
                ServerMessage::StateUpdate(s) => Some(s),
                _ => None,
            })
            .expect("Should have StateUpdate");
        // State should be from the hub (the new space)
        assert_eq!(state.session_id, hub_id);
        assert!(state.players.contains_key("p1"));
    }

    // ─── Multi-hub and exit transition tests ─────────────────────────────

    fn test_room_with_exit(room_id: &str, exit_target_room: &str, exit_type: crate::protocol::ExitType) -> RoomDefinition {
        use crate::content::RoomExitDefinition;
        RoomDefinition {
            id: room_id.to_string(),
            name: format!("Room {room_id}"),
            width: 5,
            height: 3,
            description: None,
            space_type: Some("hub".to_string()),
            tiles: vec![
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
                vec!["#".into(), ".".into(), ".".into(), "X".into(), "#".into()],
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
            ],
            spawn_points: vec![Position { x: 1, y: 1 }, Position { x: 2, y: 1 }],
            entities: vec![],
            exits: vec![RoomExitDefinition {
                id: format!("exit_{room_id}_to_{exit_target_room}"),
                position: Position { x: 3, y: 1 },
                target_room_id: exit_target_room.to_string(),
                target_spawn_id: None,
                label: format!("To {exit_target_room}"),
                exit_type,
            }],
        }
    }

    /// Build a registry with two hub spaces that have exits to each other.
    fn two_hub_registry() -> SpaceRegistry {
        use crate::protocol::ExitType;
        let room_a = test_room_with_exit("room_a", "room_b", ExitType::HubConnection);
        let room_b = test_room_with_exit("room_b", "room_a", ExitType::HubConnection);

        let mut spaces = HashMap::new();
        let mut rooms = HashMap::new();
        let mut hub_room_to_space = HashMap::new();

        let space_a_id = "hub-room_a".to_string();
        let game_a = GameInstance::new(space_a_id.clone(), &room_a).expect("valid room");
        spaces.insert(space_a_id.clone(), SpaceInstance {
            id: space_a_id.clone(),
            space_type: SpaceType::Hub,
            game: game_a,
            player_ids: Vec::new(),
        });
        hub_room_to_space.insert("room_a".to_string(), space_a_id.clone());
        rooms.insert("room_a".to_string(), room_a.clone());

        let space_b_id = "hub-room_b".to_string();
        let game_b = GameInstance::new(space_b_id.clone(), &room_b).expect("valid room");
        spaces.insert(space_b_id.clone(), SpaceInstance {
            id: space_b_id.clone(),
            space_type: SpaceType::Hub,
            game: game_b,
            player_ids: Vec::new(),
        });
        hub_room_to_space.insert("room_b".to_string(), space_b_id);
        rooms.insert("room_b".to_string(), room_b);

        let default_room = room_a;
        rooms.insert(default_room.id.clone(), default_room.clone());

        SpaceRegistry {
            spaces,
            hub_space_id: space_a_id,
            default_room,
            rooms,
            hub_room_to_space,
        }
    }

    #[test]
    fn test_multi_hub_registry_has_both_spaces() {
        let registry = two_hub_registry();
        assert!(registry.get_space("hub-room_a").is_some());
        assert!(registry.get_space("hub-room_b").is_some());
        assert_eq!(registry.hub_space_id, "hub-room_a");
    }

    #[test]
    fn test_hub_room_to_space_mapping() {
        let registry = two_hub_registry();
        assert_eq!(registry.hub_room_to_space.get("room_a").unwrap(), "hub-room_a");
        assert_eq!(registry.hub_room_to_space.get("room_b").unwrap(), "hub-room_b");
    }

    #[test]
    fn test_move_onto_hub_exit_triggers_transition() {
        let mut registry = two_hub_registry();
        // Enter hub A
        registry.enter_hub("p1", "Alice");

        // Player spawns at (1,1). Move right to (2,1) — normal tile.
        let resp1 = registry.handle_move("p1", "hub-room_a", Direction::Right);
        assert!(resp1.new_space_id.is_none(), "Normal move should not trigger transition");

        // Move right again to (3,1) — exit tile to room_b.
        let resp2 = registry.handle_move("p1", "hub-room_a", Direction::Right);
        assert_eq!(resp2.new_space_id, Some("hub-room_b".to_string()), "Exit should trigger transition");

        // Player should now be in hub-room_b.
        let space_b = registry.get_space("hub-room_b").unwrap();
        assert!(space_b.contains_player("p1"));

        // Player should NOT be in hub-room_a anymore.
        let space_a = registry.get_space("hub-room_a").unwrap();
        assert!(!space_a.contains_player("p1"));
    }

    #[test]
    fn test_hub_exit_transition_messages() {
        let mut registry = two_hub_registry();
        registry.enter_hub("p1", "Alice");
        // Move to (2,1)
        registry.handle_move("p1", "hub-room_a", Direction::Right);
        // Move to (3,1) — exit
        let resp = registry.handle_move("p1", "hub-room_a", Direction::Right);

        let has_left = resp.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceLeft(_)));
        let has_entered = resp.to_sender.iter().any(|m| matches!(m, ServerMessage::SpaceEntered(_)));
        let has_state = resp.to_sender.iter().any(|m| matches!(m, ServerMessage::StateUpdate(_)));
        assert!(has_left, "Should have SpaceLeft");
        assert!(has_entered, "Should have SpaceEntered");
        assert!(has_state, "Should have StateUpdate");

        // StateUpdate should be from room_b.
        let state = resp.to_sender.iter().find_map(|m| match m {
            ServerMessage::StateUpdate(s) => Some(s),
            _ => None,
        }).unwrap();
        assert_eq!(state.session_id, "hub-room_b");
        assert!(state.players.contains_key("p1"));
    }

    #[test]
    fn test_hub_exit_transition_spawns_at_target_spawn_point() {
        let mut registry = two_hub_registry();
        registry.enter_hub("p1", "Alice");
        registry.handle_move("p1", "hub-room_a", Direction::Right);
        let resp = registry.handle_move("p1", "hub-room_a", Direction::Right);

        let state = resp.to_sender.iter().find_map(|m| match m {
            ServerMessage::StateUpdate(s) => Some(s),
            _ => None,
        }).unwrap();
        // Should be at room_b's first spawn point (1,1).
        let player = &state.players["p1"];
        assert_eq!(player.position, Position { x: 1, y: 1 });
    }

    #[test]
    fn test_spoke_entrance_exit_creates_spoke() {
        use crate::protocol::ExitType;
        let room = test_room_with_exit("hub_room", "dungeon_room", ExitType::SpokeEntrance);

        // Create a dungeon room definition for the spoke to load.
        let dungeon_room = RoomDefinition {
            id: "dungeon_room".to_string(),
            name: "Dungeon".to_string(),
            width: 5,
            height: 3,
            description: None,
            space_type: Some("spoke".to_string()),
            tiles: vec![
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
                vec!["#".into(), ".".into(), ".".into(), ".".into(), "#".into()],
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
            ],
            spawn_points: vec![Position { x: 1, y: 1 }],
            entities: vec![],
            exits: vec![],
        };

        let mut spaces = HashMap::new();
        let mut rooms = HashMap::new();
        let mut hub_room_to_space = HashMap::new();

        let space_id = "hub-hub_room".to_string();
        let game = GameInstance::new(space_id.clone(), &room).expect("valid");
        spaces.insert(space_id.clone(), SpaceInstance {
            id: space_id.clone(),
            space_type: SpaceType::Hub,
            game,
            player_ids: Vec::new(),
        });
        hub_room_to_space.insert("hub_room".to_string(), space_id.clone());
        rooms.insert("hub_room".to_string(), room.clone());
        rooms.insert("dungeon_room".to_string(), dungeon_room);

        let mut registry = SpaceRegistry {
            spaces,
            hub_space_id: space_id,
            default_room: room,
            rooms,
            hub_room_to_space,
        };

        // Enter hub and move to exit.
        registry.enter_hub("p1", "Alice");
        registry.handle_move("p1", "hub-hub_room", Direction::Right);
        let resp = registry.handle_move("p1", "hub-hub_room", Direction::Right);

        // Should have created a new spoke.
        assert!(resp.new_space_id.is_some(), "Spoke entrance should set new_space_id");
        let spoke_id = resp.new_space_id.unwrap();

        // The new spoke should exist.
        let spoke = registry.get_space(&spoke_id).unwrap();
        assert_eq!(spoke.space_type, SpaceType::Spoke);
        assert!(spoke.contains_player("p1"));

        // Player should NOT be in the hub anymore.
        let hub = registry.get_space("hub-hub_room").unwrap();
        assert!(!hub.contains_player("p1"));
    }

    #[test]
    fn test_normal_move_no_exit() {
        let mut registry = two_hub_registry();
        registry.enter_hub("p1", "Alice");
        // Move right once (1,1) -> (2,1), which is a normal floor tile.
        let resp = registry.handle_move("p1", "hub-room_a", Direction::Right);
        assert!(resp.new_space_id.is_none());
        assert_eq!(resp.to_sender.len(), 1);
        match &resp.to_sender[0] {
            ServerMessage::StateUpdate(state) => {
                assert_eq!(state.players["p1"].position, Position { x: 2, y: 1 });
            }
            other => panic!("Expected StateUpdate, got {other:?}"),
        }
    }

    #[test]
    fn test_exit_info_in_game_state() {
        let registry = two_hub_registry();
        let state = registry.get_state("hub-room_a").unwrap();
        assert!(!state.room.exits.is_empty(), "Room exits should be in GameState");
        let exit = &state.room.exits[0];
        assert_eq!(exit.target_room_id, "room_b");
        assert_eq!(exit.position, Position { x: 3, y: 1 });
    }
}
