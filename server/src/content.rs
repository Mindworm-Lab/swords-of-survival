/// Content loading — reads game content (rooms, entities, items) from JSON files.
///
/// Content directory defaults to `../content/` relative to the working directory,
/// overridable via the `CONTENT_DIR` environment variable.
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::protocol::{Position, Room, Tile, TileType};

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

/// Load the hub room definition ("hub_town").
///
/// Falls back to the provided default room if `hub_town.json` cannot be loaded.
#[allow(dead_code)]
pub fn load_hub_room(fallback: &RoomDefinition) -> RoomDefinition {
    load_room_by_id("hub_town").unwrap_or_else(|_| fallback.clone())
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
            properties: None,
        }),
        "." => Ok(Tile {
            tile_type: TileType::Floor,
            symbol: ".".to_string(),
            walkable: true,
            properties: None,
        }),
        "+" => Ok(Tile {
            tile_type: TileType::Door,
            symbol: "+".to_string(),
            walkable: true,
            properties: None,
        }),
        "~" => Ok(Tile {
            tile_type: TileType::Water,
            symbol: "~".to_string(),
            walkable: false,
            properties: None,
        }),
        "=" => Ok(Tile {
            tile_type: TileType::Lava,
            symbol: "=".to_string(),
            walkable: false,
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
        let result = tile_from_code("X");
        assert!(result.is_err());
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
        // Door at row 7, col 19
        assert_eq!(room.tiles[7][19].tile_type, TileType::Door);
    }
}
