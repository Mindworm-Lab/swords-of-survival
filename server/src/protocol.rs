/// Protocol types for Swords of Survival.
///
/// These types mirror the canonical definitions in `protocol/src/types.ts`.
/// All JSON field names use camelCase. Tagged unions use `#[serde(tag = "type", content = "payload")]`.
use std::collections::HashMap;

use serde::{Deserialize, Serialize};

// ─── Primitives ──────────────────────────────────────────────────────────────

/// Cardinal movement directions on the tile grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Up,
    Down,
    Left,
    Right,
}

/// Integer coordinates on the tile grid. Origin (0,0) is top-left.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Position {
    pub x: i32,
    pub y: i32,
}

/// Tile terrain types.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TileType {
    Wall,
    Floor,
    Door,
    Water,
    Lava,
}

/// A single tile in the room grid.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tile {
    pub tile_type: TileType,
    pub symbol: String,
    pub walkable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub properties: Option<HashMap<String, serde_json::Value>>,
}

// ─── Game Entities ───────────────────────────────────────────────────────────

/// A player in the game world.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: String,
    pub username: String,
    pub position: Position,
    pub health: i32,
    pub max_health: i32,
    /// The display symbol for this player (typically "@").
    pub symbol: String,
}

/// A non-player entity in the game world.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entity {
    pub id: String,
    pub entity_type: String,
    pub position: Position,
    pub symbol: String,
    pub properties: HashMap<String, serde_json::Value>,
}

// ─── Room & Game State ───────────────────────────────────────────────────────

/// A room in the game world.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Room {
    pub id: String,
    pub width: u32,
    pub height: u32,
    /// 2D grid of tiles, indexed as tiles[y][x]. Row-major order.
    pub tiles: Vec<Vec<Tile>>,
}

/// Complete game state snapshot.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameState {
    pub session_id: String,
    pub tick: u64,
    pub room: Room,
    /// Players keyed by player ID.
    pub players: HashMap<String, Player>,
    /// Entities keyed by entity ID.
    pub entities: HashMap<String, Entity>,
}

/// Summary information about a game session.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub session_id: String,
    pub player_count: u32,
    pub max_players: u32,
    pub room_id: String,
    /// The player ID assigned to the requesting client.
    pub player_id: String,
}

// ─── Space Model ─────────────────────────────────────────────────────────────

/// The type of a space in the hub-and-spoke model.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SpaceType {
    Hub,
    Spoke,
}

/// Payload sent when a player enters a space.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceEnteredPayload {
    pub space_id: String,
    pub space_type: SpaceType,
    pub player_id: String,
}

/// Payload sent when a player leaves a space.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceLeftPayload {
    pub space_id: String,
    pub player_id: String,
}

/// Client request to transition between spaces.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceTransitionPayload {
    pub target_space_id: String,
}

// ─── Client → Server Messages ────────────────────────────────────────────────

/// Messages sent from client to server.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload")]
pub enum ClientMessage {
    #[serde(rename = "join")]
    Join(JoinPayload),
    #[serde(rename = "move")]
    Move(MovePayload),
    #[serde(rename = "action")]
    Action(ActionPayload),
    #[serde(rename = "create_session")]
    CreateSession(CreateSessionPayload),
    #[serde(rename = "leave")]
    Leave(EmptyPayload),
    #[serde(rename = "ping")]
    Ping(EmptyPayload),
    #[serde(rename = "space_transition")]
    SpaceTransition(SpaceTransitionPayload),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinPayload {
    pub username: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovePayload {
    pub direction: Direction,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionPayload {
    pub action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSessionPayload {
    pub username: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub room_id: Option<String>,
}

/// Empty payload for messages that carry no data.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EmptyPayload {}

// ─── Server → Client Messages ────────────────────────────────────────────────

/// Messages sent from server to client.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload")]
pub enum ServerMessage {
    #[serde(rename = "state_update")]
    StateUpdate(GameState),
    #[serde(rename = "player_joined")]
    PlayerJoined(PlayerJoinedPayload),
    #[serde(rename = "player_left")]
    PlayerLeft(PlayerLeftPayload),
    #[serde(rename = "session_created")]
    SessionCreated(SessionInfo),
    #[serde(rename = "session_joined")]
    SessionJoined(SessionInfo),
    #[serde(rename = "error")]
    Error(ErrorPayload),
    #[serde(rename = "pong")]
    Pong(EmptyPayload),
    #[serde(rename = "move_result")]
    MoveResult(MoveResultPayload),
    #[serde(rename = "space_entered")]
    SpaceEntered(SpaceEnteredPayload),
    #[serde(rename = "space_left")]
    SpaceLeft(SpaceLeftPayload),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerJoinedPayload {
    pub player_id: String,
    pub username: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerLeftPayload {
    pub player_id: String,
    pub username: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorPayload {
    pub code: String,
    pub message: String,
}

/// Immediate feedback for a move attempt — sent before state_update broadcast.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveResultPayload {
    pub accepted: bool,
    pub position: Position,
    pub direction: Direction,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

// ─── Error Codes ─────────────────────────────────────────────────────────────

/// Well-known error codes from PROTOCOL.md.
pub mod error_codes {
    pub const INVALID_MESSAGE: &str = "invalid_message";
    pub const SESSION_NOT_FOUND: &str = "session_not_found";
    pub const SESSION_FULL: &str = "session_full";
    pub const NOT_IN_SESSION: &str = "not_in_session";
    pub const INVALID_MOVE: &str = "invalid_move";
    pub const UNKNOWN_ACTION: &str = "unknown_action";
    pub const SPACE_NOT_FOUND: &str = "space_not_found";
    pub const ALREADY_IN_SPACE: &str = "already_in_space";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_client_join_serialization() {
        let msg = ClientMessage::Join(JoinPayload {
            username: "Aragorn".to_string(),
            session_id: Some("abc-123".to_string()),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "join");
        assert_eq!(json["payload"]["username"], "Aragorn");
        assert_eq!(json["payload"]["sessionId"], "abc-123");
    }

    #[test]
    fn test_client_join_without_session_id() {
        let msg = ClientMessage::Join(JoinPayload {
            username: "Gandalf".to_string(),
            session_id: None,
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "join");
        assert_eq!(json["payload"]["username"], "Gandalf");
        assert!(json["payload"].get("sessionId").is_none());
    }

    #[test]
    fn test_client_move_serialization() {
        let msg = ClientMessage::Move(MovePayload {
            direction: Direction::Up,
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "move");
        assert_eq!(json["payload"]["direction"], "up");
    }

    #[test]
    fn test_client_create_session_serialization() {
        let msg = ClientMessage::CreateSession(CreateSessionPayload {
            username: "Gandalf".to_string(),
            room_id: None,
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "create_session");
        assert_eq!(json["payload"]["username"], "Gandalf");
        assert!(json["payload"].get("roomId").is_none());
    }

    #[test]
    fn test_client_leave_serialization() {
        let msg = ClientMessage::Leave(EmptyPayload {});
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "leave");
        assert_eq!(json["payload"], serde_json::json!({}));
    }

    #[test]
    fn test_client_ping_serialization() {
        let msg = ClientMessage::Ping(EmptyPayload {});
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "ping");
        assert_eq!(json["payload"], serde_json::json!({}));
    }

    #[test]
    fn test_server_pong_serialization() {
        let msg = ServerMessage::Pong(EmptyPayload {});
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "pong");
        assert_eq!(json["payload"], serde_json::json!({}));
    }

    #[test]
    fn test_server_error_serialization() {
        let msg = ServerMessage::Error(ErrorPayload {
            code: "session_not_found".to_string(),
            message: "No session with ID 'xyz'".to_string(),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "error");
        assert_eq!(json["payload"]["code"], "session_not_found");
        assert_eq!(json["payload"]["message"], "No session with ID 'xyz'");
    }

    #[test]
    fn test_server_session_created_serialization() {
        let msg = ServerMessage::SessionCreated(SessionInfo {
            session_id: "abc-123".to_string(),
            player_count: 1,
            max_players: 4,
            room_id: "starter_room".to_string(),
            player_id: "p-1".to_string(),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "session_created");
        assert_eq!(json["payload"]["sessionId"], "abc-123");
        assert_eq!(json["payload"]["playerCount"], 1);
        assert_eq!(json["payload"]["maxPlayers"], 4);
        assert_eq!(json["payload"]["roomId"], "starter_room");
        assert_eq!(json["payload"]["playerId"], "p-1");
    }

    #[test]
    fn test_server_player_joined_serialization() {
        let msg = ServerMessage::PlayerJoined(PlayerJoinedPayload {
            player_id: "p-456".to_string(),
            username: "Legolas".to_string(),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "player_joined");
        assert_eq!(json["payload"]["playerId"], "p-456");
        assert_eq!(json["payload"]["username"], "Legolas");
    }

    #[test]
    fn test_tile_serialization() {
        let tile = Tile {
            tile_type: TileType::Wall,
            symbol: "#".to_string(),
            walkable: false,
            properties: None,
        };
        let json = serde_json::to_value(&tile).expect("serialize");
        assert_eq!(json["tileType"], "wall");
        assert_eq!(json["symbol"], "#");
        assert_eq!(json["walkable"], false);
        assert!(json.get("properties").is_none());
    }

    #[test]
    fn test_direction_deserialization() {
        let json_str = r#"{"type":"move","payload":{"direction":"left"}}"#;
        let msg: ClientMessage = serde_json::from_str(json_str).expect("deserialize");
        assert_eq!(
            msg,
            ClientMessage::Move(MovePayload {
                direction: Direction::Left,
            })
        );
    }

    #[test]
    fn test_game_state_serialization() {
        let state = GameState {
            session_id: "s-1".to_string(),
            tick: 42,
            room: Room {
                id: "starter_room".to_string(),
                width: 2,
                height: 1,
                tiles: vec![vec![
                    Tile {
                        tile_type: TileType::Floor,
                        symbol: ".".to_string(),
                        walkable: true,
                        properties: None,
                    },
                    Tile {
                        tile_type: TileType::Wall,
                        symbol: "#".to_string(),
                        walkable: false,
                        properties: None,
                    },
                ]],
            },
            players: HashMap::new(),
            entities: HashMap::new(),
        };
        let json = serde_json::to_value(&state).expect("serialize");
        assert_eq!(json["sessionId"], "s-1");
        assert_eq!(json["tick"], 42);
        assert_eq!(json["room"]["id"], "starter_room");
        assert_eq!(json["room"]["tiles"][0][0]["tileType"], "floor");
        assert_eq!(json["room"]["tiles"][0][1]["tileType"], "wall");
    }

    #[test]
    fn test_roundtrip_client_message() {
        let original = ClientMessage::Action(ActionPayload {
            action: "attack".to_string(),
            target: Some("skeleton-01".to_string()),
        });
        let json_str = serde_json::to_string(&original).expect("serialize");
        let deserialized: ClientMessage = serde_json::from_str(&json_str).expect("deserialize");
        assert_eq!(original, deserialized);
    }

    #[test]
    fn test_roundtrip_server_message() {
        let original = ServerMessage::Error(ErrorPayload {
            code: error_codes::INVALID_MOVE.to_string(),
            message: "Can't walk through walls".to_string(),
        });
        let json_str = serde_json::to_string(&original).expect("serialize");
        let deserialized: ServerMessage = serde_json::from_str(&json_str).expect("deserialize");
        assert_eq!(original, deserialized);
    }

    // ─── Space Model Tests ───────────────────────────────────────────────────

    #[test]
    fn test_space_type_serialization() {
        let hub = SpaceType::Hub;
        let spoke = SpaceType::Spoke;
        assert_eq!(serde_json::to_value(hub).unwrap(), "hub");
        assert_eq!(serde_json::to_value(spoke).unwrap(), "spoke");
    }

    #[test]
    fn test_space_type_deserialization() {
        let hub: SpaceType = serde_json::from_str(r#""hub""#).unwrap();
        let spoke: SpaceType = serde_json::from_str(r#""spoke""#).unwrap();
        assert_eq!(hub, SpaceType::Hub);
        assert_eq!(spoke, SpaceType::Spoke);
    }

    #[test]
    fn test_move_result_accepted_serialization() {
        let msg = ServerMessage::MoveResult(MoveResultPayload {
            accepted: true,
            position: Position { x: 3, y: 2 },
            direction: Direction::Right,
            reason: None,
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "move_result");
        assert_eq!(json["payload"]["accepted"], true);
        assert_eq!(json["payload"]["position"]["x"], 3);
        assert_eq!(json["payload"]["position"]["y"], 2);
        assert_eq!(json["payload"]["direction"], "right");
        assert!(json["payload"].get("reason").is_none());
    }

    #[test]
    fn test_move_result_rejected_serialization() {
        let msg = ServerMessage::MoveResult(MoveResultPayload {
            accepted: false,
            position: Position { x: 1, y: 1 },
            direction: Direction::Up,
            reason: Some("not_walkable".to_string()),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "move_result");
        assert_eq!(json["payload"]["accepted"], false);
        assert_eq!(json["payload"]["reason"], "not_walkable");
    }

    #[test]
    fn test_roundtrip_move_result() {
        let original = ServerMessage::MoveResult(MoveResultPayload {
            accepted: true,
            position: Position { x: 5, y: 3 },
            direction: Direction::Down,
            reason: None,
        });
        let json_str = serde_json::to_string(&original).expect("serialize");
        let deserialized: ServerMessage = serde_json::from_str(&json_str).expect("deserialize");
        assert_eq!(original, deserialized);
    }

    #[test]
    fn test_space_entered_serialization() {
        let msg = ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: "hub-1".to_string(),
            space_type: SpaceType::Hub,
            player_id: "p-1".to_string(),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "space_entered");
        assert_eq!(json["payload"]["spaceId"], "hub-1");
        assert_eq!(json["payload"]["spaceType"], "hub");
        assert_eq!(json["payload"]["playerId"], "p-1");
    }

    #[test]
    fn test_space_left_serialization() {
        let msg = ServerMessage::SpaceLeft(SpaceLeftPayload {
            space_id: "spoke-1".to_string(),
            player_id: "p-1".to_string(),
        });
        let json = serde_json::to_value(&msg).expect("serialize");
        assert_eq!(json["type"], "space_left");
        assert_eq!(json["payload"]["spaceId"], "spoke-1");
        assert_eq!(json["payload"]["playerId"], "p-1");
    }

    #[test]
    fn test_space_transition_client_message() {
        let json_str = r#"{"type":"space_transition","payload":{"targetSpaceId":"spoke-42"}}"#;
        let msg: ClientMessage = serde_json::from_str(json_str).expect("deserialize");
        assert_eq!(
            msg,
            ClientMessage::SpaceTransition(SpaceTransitionPayload {
                target_space_id: "spoke-42".to_string(),
            })
        );
    }

    #[test]
    fn test_session_info_includes_player_id() {
        let info = SessionInfo {
            session_id: "s-1".to_string(),
            player_count: 1,
            max_players: 4,
            room_id: "test".to_string(),
            player_id: "p-123".to_string(),
        };
        let json = serde_json::to_value(&info).expect("serialize");
        assert_eq!(json["playerId"], "p-123");
    }

    #[test]
    fn test_roundtrip_space_entered() {
        let original = ServerMessage::SpaceEntered(SpaceEnteredPayload {
            space_id: "hub-main".to_string(),
            space_type: SpaceType::Hub,
            player_id: "p-abc".to_string(),
        });
        let json_str = serde_json::to_string(&original).expect("serialize");
        let deserialized: ServerMessage = serde_json::from_str(&json_str).expect("deserialize");
        assert_eq!(original, deserialized);
    }

    #[test]
    fn test_roundtrip_space_transition() {
        let original = ClientMessage::SpaceTransition(SpaceTransitionPayload {
            target_space_id: "spoke-99".to_string(),
        });
        let json_str = serde_json::to_string(&original).expect("serialize");
        let deserialized: ClientMessage = serde_json::from_str(&json_str).expect("deserialize");
        assert_eq!(original, deserialized);
    }
}
