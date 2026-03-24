/// Content loading — reads game content (rooms, entities, items) from JSON files.
///
/// Content directory defaults to `../content/` relative to the working directory,
/// overridable via the `CONTENT_DIR` environment variable.
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::protocol::{ExitType, Position, Room, RoomExit, Tile, TileType};

/// Raw room definition as stored in content JSON files.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomDefinition {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    #[allow(dead_code)]
    pub description: Option<String>,
    /// Space type: "hub" or "spoke". Defaults to "spoke" when absent.
    #[allow(dead_code)]
    pub space_type: Option<String>,
    /// 2D grid of single-char tile codes. tiles[y][x].
    pub tiles: Vec<Vec<String>>,
    pub spawn_points: Vec<Position>,
    #[allow(dead_code)]
    pub entities: Vec<serde_json::Value>,
    /// Exit connections to other rooms.
    #[serde(default)]
    pub exits: Vec<RoomExitDefinition>,
}

/// Raw exit definition as stored in content JSON files.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomExitDefinition {
    pub id: String,
    pub position: Position,
    pub target_room_id: String,
    pub target_spawn_id: Option<String>,
    pub label: String,
    pub exit_type: ExitType,
}

/// Resolve the content directory path.
pub fn content_dir() -> PathBuf {
    std::env::var("CONTENT_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("../content"))
}

/// Load a room definition from a JSON file.
pub fn load_room_definition(path: &Path) -> Result<RoomDefinition, ContentError> {
    let data = std::fs::read_to_string(path).map_err(|e| ContentError::Io {
        path: path.display().to_string(),
        source: e,
    })?;
    let def: RoomDefinition =
        serde_json::from_str(&data).map_err(|e| ContentError::Parse {
            path: path.display().to_string(),
            source: e,
        })?;
    Ok(def)
}

/// Load a room definition by room ID (looks in content/rooms/<id>.json).
pub fn load_room_by_id(room_id: &str) -> Result<RoomDefinition, ContentError> {
    let dir = content_dir();
    let path = dir.join("rooms").join(format!("{room_id}.json"));
    load_room_definition(&path)
}

/// Load the hub room definition ("towne_square").
///
/// Falls back to the provided default room if `towne_square.json` cannot be loaded.
#[allow(dead_code)]
pub fn load_hub_room(fallback: &RoomDefinition) -> RoomDefinition {
    load_room_by_id("towne_square").unwrap_or_else(|_| fallback.clone())
}

/// Return the resolved space type for a room definition.
///
/// Returns the `space_type` field if present, otherwise defaults to `"spoke"`.
#[allow(dead_code)]
pub fn resolved_space_type(def: &RoomDefinition) -> &str {
    def.space_type.as_deref().unwrap_or("spoke")
}

/// Convert a single-char tile code to a resolved Tile.
pub fn tile_from_code(code: &str) -> Result<Tile, ContentError> {
    match code {
        "#" => Ok(Tile {
            tile_type: TileType::Wall,
            symbol: "#".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "." => Ok(Tile {
            tile_type: TileType::Floor,
            symbol: ".".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "+" => Ok(Tile {
            tile_type: TileType::Door,
            symbol: "+".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "~" => Ok(Tile {
            tile_type: TileType::Water,
            symbol: "~".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "=" => Ok(Tile {
            tile_type: TileType::Lava,
            symbol: "=".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "," => Ok(Tile {
            tile_type: TileType::Grass,
            symbol: ",".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        ":" => Ok(Tile {
            tile_type: TileType::Dirt,
            symbol: ":".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "_" => Ok(Tile {
            tile_type: TileType::Sand,
            symbol: "_".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "o" => Ok(Tile {
            tile_type: TileType::Stone,
            symbol: "o".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "b" => Ok(Tile {
            tile_type: TileType::Bridge,
            symbol: "=".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "<" => Ok(Tile {
            tile_type: TileType::StairsUp,
            symbol: "<".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        ">" => Ok(Tile {
            tile_type: TileType::StairsDown,
            symbol: ">".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "T" => Ok(Tile {
            tile_type: TileType::Tree,
            symbol: "T".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "t" => Ok(Tile {
            tile_type: TileType::Bush,
            symbol: "t".to_string(),
            walkable: false,
            elevation: None,
            properties: None,
        }),
        "%" => Ok(Tile {
            tile_type: TileType::Road,
            symbol: "%".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "O" => Ok(Tile {
            tile_type: TileType::Cobblestone,
            symbol: "O".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        ";" => Ok(Tile {
            tile_type: TileType::Gravel,
            symbol: ";".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "s" => Ok(Tile {
            tile_type: TileType::Swamp,
            symbol: "s".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "i" => Ok(Tile {
            tile_type: TileType::Ice,
            symbol: "i".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "*" => Ok(Tile {
            tile_type: TileType::Snow,
            symbol: "*".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        "X" => Ok(Tile {
            tile_type: TileType::ExitPortal,
            symbol: "X".to_string(),
            walkable: true,
            elevation: None,
            properties: None,
        }),
        other => Err(ContentError::UnknownTileCode(other.to_string())),
    }
}

/// Convert a `RoomDefinition` (with char codes) into a protocol `Room` (with resolved tiles).
pub fn resolve_room(def: &RoomDefinition) -> Result<Room, ContentError> {
    let mut tiles = Vec::with_capacity(def.tiles.len());
    for (y, row) in def.tiles.iter().enumerate() {
        let mut tile_row = Vec::with_capacity(row.len());
        for (x, code) in row.iter().enumerate() {
            tile_row.push(tile_from_code(code).map_err(|e| {
                ContentError::TileResolve {
                    x,
                    y,
                    source: Box::new(e),
                }
            })?);
        }
        tiles.push(tile_row);
    }
    Ok(Room {
        id: def.id.clone(),
        width: def.width,
        height: def.height,
        tiles,
        exits: def.exits.iter().map(|e| RoomExit {
                id: e.id.clone(),
                position: e.position,
                target_room_id: e.target_room_id.clone(),
                target_spawn_id: e.target_spawn_id.clone(),
                label: e.label.clone(),
                exit_type: e.exit_type,
            }).collect(),
    })
}

/// Errors that can occur during content loading.
#[derive(Debug)]
pub enum ContentError {
    Io {
        path: String,
        source: std::io::Error,
    },
    Parse {
        path: String,
        source: serde_json::Error,
    },
    UnknownTileCode(String),
    TileResolve {
        x: usize,
        y: usize,
        source: Box<ContentError>,
    },
}

impl std::fmt::Display for ContentError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ContentError::Io { path, source } => {
                write!(f, "failed to read content file '{path}': {source}")
            }
            ContentError::Parse { path, source } => {
                write!(f, "failed to parse content file '{path}': {source}")
            }
            ContentError::UnknownTileCode(code) => {
                write!(f, "unknown tile code: '{code}'")
            }
            ContentError::TileResolve { x, y, source } => {
                write!(f, "failed to resolve tile at ({x}, {y}): {source}")
            }
        }
    }
}

impl std::error::Error for ContentError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            ContentError::Io { source, .. } => Some(source),
            ContentError::Parse { source, .. } => Some(source),
            ContentError::TileResolve { source, .. } => Some(source.as_ref()),
            ContentError::UnknownTileCode(_) => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_tile_from_code_wall() {
        let tile = tile_from_code("#").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Wall);
        assert_eq!(tile.symbol, "#");
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_floor() {
        let tile = tile_from_code(".").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Floor);
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_door() {
        let tile = tile_from_code("+").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Door);
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_water() {
        let tile = tile_from_code("~").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Water);
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_lava() {
        let tile = tile_from_code("=").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Lava);
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_unknown() {
        let result = tile_from_code("?");
        assert!(result.is_err());
    }

    // ─── New Tile Type Tests ─────────────────────────────────────────────

    #[test]
    fn test_tile_from_code_grass() {
        let tile = tile_from_code(",").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Grass);
        assert_eq!(tile.symbol, ",");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_dirt() {
        let tile = tile_from_code(":").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Dirt);
        assert_eq!(tile.symbol, ":");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_sand() {
        let tile = tile_from_code("_").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Sand);
        assert_eq!(tile.symbol, "_");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_stone() {
        let tile = tile_from_code("o").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Stone);
        assert_eq!(tile.symbol, "o");
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_bridge() {
        let tile = tile_from_code("b").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Bridge);
        assert_eq!(tile.symbol, "=");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_stairs_up() {
        let tile = tile_from_code("<").expect("valid code");
        assert_eq!(tile.tile_type, TileType::StairsUp);
        assert_eq!(tile.symbol, "<");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_stairs_down() {
        let tile = tile_from_code(">").expect("valid code");
        assert_eq!(tile.tile_type, TileType::StairsDown);
        assert_eq!(tile.symbol, ">");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_tree() {
        let tile = tile_from_code("T").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Tree);
        assert_eq!(tile.symbol, "T");
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_bush() {
        let tile = tile_from_code("t").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Bush);
        assert_eq!(tile.symbol, "t");
        assert!(!tile.walkable);
    }

    #[test]
    fn test_tile_from_code_road() {
        let tile = tile_from_code("%").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Road);
        assert_eq!(tile.symbol, "%");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_cobblestone() {
        let tile = tile_from_code("O").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Cobblestone);
        assert_eq!(tile.symbol, "O");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_gravel() {
        let tile = tile_from_code(";").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Gravel);
        assert_eq!(tile.symbol, ";");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_swamp() {
        let tile = tile_from_code("s").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Swamp);
        assert_eq!(tile.symbol, "s");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_ice() {
        let tile = tile_from_code("i").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Ice);
        assert_eq!(tile.symbol, "i");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_snow() {
        let tile = tile_from_code("*").expect("valid code");
        assert_eq!(tile.tile_type, TileType::Snow);
        assert_eq!(tile.symbol, "*");
        assert!(tile.walkable);
    }

    #[test]
    fn test_tile_from_code_exit_portal() {
        let tile = tile_from_code("X").expect("valid code");
        assert_eq!(tile.tile_type, TileType::ExitPortal);
        assert_eq!(tile.symbol, "X");
        assert!(tile.walkable);
    }

    #[test]
    fn test_resolve_room_with_new_tile_types() {
        let def = RoomDefinition {
            id: "mixed".to_string(),
            name: "Mixed Room".to_string(),
            width: 4,
            height: 2,
            description: None,
            space_type: None,
            tiles: vec![
                vec!["T".to_string(), ",".to_string(), "b".to_string(), "X".to_string()],
                vec!["o".to_string(), "s".to_string(), "<".to_string(), ">".to_string()],
            ],
            spawn_points: vec![Position { x: 1, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        let room = resolve_room(&def).expect("valid room");
        assert_eq!(room.tiles[0][0].tile_type, TileType::Tree);
        assert_eq!(room.tiles[0][1].tile_type, TileType::Grass);
        assert_eq!(room.tiles[0][2].tile_type, TileType::Bridge);
        assert_eq!(room.tiles[0][3].tile_type, TileType::ExitPortal);
        assert_eq!(room.tiles[1][0].tile_type, TileType::Stone);
        assert_eq!(room.tiles[1][1].tile_type, TileType::Swamp);
        assert_eq!(room.tiles[1][2].tile_type, TileType::StairsUp);
        assert_eq!(room.tiles[1][3].tile_type, TileType::StairsDown);
    }

    #[test]
    fn test_resolve_room_simple() {
        let def = RoomDefinition {
            id: "test".to_string(),
            name: "Test Room".to_string(),
            width: 3,
            height: 2,
            description: None,
            space_type: None,
            tiles: vec![
                vec!["#".to_string(), ".".to_string(), "#".to_string()],
                vec!["#".to_string(), "+".to_string(), "#".to_string()],
            ],
            spawn_points: vec![Position { x: 1, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        let room = resolve_room(&def).expect("valid room");
        assert_eq!(room.id, "test");
        assert_eq!(room.width, 3);
        assert_eq!(room.height, 2);
        assert_eq!(room.tiles.len(), 2);
        assert_eq!(room.tiles[0].len(), 3);
        assert_eq!(room.tiles[0][1].tile_type, TileType::Floor);
        assert_eq!(room.tiles[1][1].tile_type, TileType::Door);
    }

    #[test]
    fn test_resolved_space_type_default() {
        let def = RoomDefinition {
            id: "test".to_string(),
            name: "Test".to_string(),
            width: 1,
            height: 1,
            description: None,
            space_type: None,
            tiles: vec![vec![".".to_string()]],
            spawn_points: vec![Position { x: 0, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        assert_eq!(resolved_space_type(&def), "spoke");
    }

    #[test]
    fn test_resolved_space_type_hub() {
        let def = RoomDefinition {
            id: "hub".to_string(),
            name: "Hub".to_string(),
            width: 1,
            height: 1,
            description: None,
            space_type: Some("hub".to_string()),
            tiles: vec![vec![".".to_string()]],
            spawn_points: vec![Position { x: 0, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        assert_eq!(resolved_space_type(&def), "hub");
    }

    #[test]
    fn test_resolved_space_type_spoke_explicit() {
        let def = RoomDefinition {
            id: "spoke".to_string(),
            name: "Spoke".to_string(),
            width: 1,
            height: 1,
            description: None,
            space_type: Some("spoke".to_string()),
            tiles: vec![vec![".".to_string()]],
            spawn_points: vec![Position { x: 0, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        assert_eq!(resolved_space_type(&def), "spoke");
    }

    #[test]
    fn test_load_starter_room_from_content() {
        // This test requires the content directory to be present
        let path = PathBuf::from("../content/rooms/starter_room.json");
        if !path.exists() {
            // Skip if not running from server directory
            return;
        }
        let def = load_room_definition(&path).expect("load starter room");
        assert_eq!(def.id, "starter_room");
        assert_eq!(def.width, 20);
        assert_eq!(def.height, 15);
        assert_eq!(def.tiles.len(), 15);
        assert_eq!(def.tiles[0].len(), 20);
        assert!(!def.spawn_points.is_empty());

        let room = resolve_room(&def).expect("resolve room");
        assert_eq!(room.tiles[0][0].tile_type, TileType::Wall);
        assert_eq!(room.tiles[1][1].tile_type, TileType::Floor);
        // Water tiles at row 12, cols 3-4
        assert_eq!(room.tiles[12][3].tile_type, TileType::Water);
        // Exit portal at row 7, col 19 (was door before hub exits were added)
        assert_eq!(room.tiles[7][19].tile_type, TileType::ExitPortal);
    }

    #[test]
    fn test_resolve_room_with_exits() {
        let def = RoomDefinition {
            id: "hub".to_string(),
            name: "Hub".to_string(),
            width: 3,
            height: 2,
            description: None,
            space_type: Some("hub".to_string()),
            tiles: vec![
                vec!["#".to_string(), ".".to_string(), "X".to_string()],
                vec!["#".to_string(), ".".to_string(), "#".to_string()],
            ],
            spawn_points: vec![Position { x: 1, y: 0 }],
            entities: vec![],
            exits: vec![RoomExitDefinition {
                id: "exit-1".to_string(),
                position: Position { x: 2, y: 0 },
                target_room_id: "harbor".to_string(),
                target_spawn_id: Some("west_gate".to_string()),
                label: "To Harbor".to_string(),
                exit_type: ExitType::HubConnection,
            }],
        };
        let room = resolve_room(&def).expect("valid room");
        assert_eq!(room.exits.len(), 1);
        assert_eq!(room.exits[0].id, "exit-1");
        assert_eq!(room.exits[0].position, Position { x: 2, y: 0 });
        assert_eq!(room.exits[0].target_room_id, "harbor");
        assert_eq!(room.exits[0].target_spawn_id.as_deref(), Some("west_gate"));
        assert_eq!(room.exits[0].label, "To Harbor");
        assert_eq!(room.exits[0].exit_type, ExitType::HubConnection);
    }

    #[test]
    fn test_resolve_room_with_spoke_entrance_exit() {
        let def = RoomDefinition {
            id: "forest".to_string(),
            name: "Forest".to_string(),
            width: 1,
            height: 1,
            description: None,
            space_type: None,
            tiles: vec![vec!["X".to_string()]],
            spawn_points: vec![Position { x: 0, y: 0 }],
            entities: vec![],
            exits: vec![RoomExitDefinition {
                id: "dungeon-entrance".to_string(),
                position: Position { x: 0, y: 0 },
                target_room_id: "dungeon_1".to_string(),
                target_spawn_id: None,
                label: "Enter Dungeon".to_string(),
                exit_type: ExitType::SpokeEntrance,
            }],
        };
        let room = resolve_room(&def).expect("valid room");
        assert_eq!(room.exits.len(), 1);
        assert_eq!(room.exits[0].exit_type, ExitType::SpokeEntrance);
        assert!(room.exits[0].target_spawn_id.is_none());
    }

    #[test]
    fn test_resolve_room_without_exits() {
        let def = RoomDefinition {
            id: "no_exits".to_string(),
            name: "No Exits".to_string(),
            width: 1,
            height: 1,
            description: None,
            space_type: None,
            tiles: vec![vec![".".to_string()]],
            spawn_points: vec![Position { x: 0, y: 0 }],
            entities: vec![],
            exits: vec![],
        };
        let room = resolve_room(&def).expect("valid room");
        assert!(room.exits.is_empty());
    }

    #[test]
    fn test_room_definition_deserialization_without_exits() {
        // JSON without exits field should deserialize with empty vec (serde default).
        let json = r#"{
            "id": "no_exits",
            "name": "No Exits Room",
            "width": 1,
            "height": 1,
            "tiles": [["."]],
            "spawnPoints": [{"x": 0, "y": 0}],
            "entities": []
        }"#;
        let def: RoomDefinition = serde_json::from_str(json).expect("deserialize");
        assert!(def.exits.is_empty());
    }

    #[test]
    fn test_room_definition_deserialization_with_exits() {
        let json = r#"{
            "id": "with_exits",
            "name": "Room With Exits",
            "width": 5,
            "height": 5,
            "tiles": [[".", ".", ".", ".", "X"]],
            "spawnPoints": [{"x": 0, "y": 0}],
            "entities": [],
            "exits": [
                {
                    "id": "e1",
                    "position": {"x": 4, "y": 0},
                    "targetRoomId": "next_room",
                    "targetSpawnId": "west_spawn",
                    "label": "Go East",
                    "exitType": "hub_connection"
                },
                {
                    "id": "e2",
                    "position": {"x": 2, "y": 4},
                    "targetRoomId": "cave",
                    "label": "Enter Cave",
                    "exitType": "spoke_entrance"
                }
            ]
        }"#;
        let def: RoomDefinition = serde_json::from_str(json).expect("deserialize");
        assert_eq!(def.exits.len(), 2);
        assert_eq!(def.exits[0].id, "e1");
        assert_eq!(def.exits[0].exit_type, ExitType::HubConnection);
        assert_eq!(def.exits[0].target_spawn_id.as_deref(), Some("west_spawn"));
        assert_eq!(def.exits[1].id, "e2");
        assert_eq!(def.exits[1].exit_type, ExitType::SpokeEntrance);
        assert!(def.exits[1].target_spawn_id.is_none());
    }
}
