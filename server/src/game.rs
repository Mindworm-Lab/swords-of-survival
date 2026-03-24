/// Game state management — rooms, players, move validation.
///
/// This module contains the core game simulation logic. All game state mutations
/// happen here. The session layer calls into this module to process player actions.
use std::collections::HashMap;

use crate::content::{self, ContentError, RoomDefinition};
use crate::protocol::{
    Direction, Entity, GameState, Player, Position, Room, SpaceType, Tile,
};

/// The default room to load when no room ID is specified.
pub const DEFAULT_ROOM_ID: &str = "starter_room";

/// Maximum players per session.
pub const MAX_PLAYERS: u32 = 4;

/// Default player health.
const DEFAULT_HEALTH: i32 = 100;

/// Default player symbol.
const DEFAULT_SYMBOL: &str = "@";

/// A live game instance — holds the current state of one session's game world.
#[derive(Debug, Clone)]
pub struct GameInstance {
    pub session_id: String,
    pub tick: u64,
    pub room: Room,
    pub players: HashMap<String, Player>,
    pub entities: HashMap<String, Entity>,
    /// Optional metadata: what kind of space this game runs in.
    #[allow(dead_code)]
    pub space_type: Option<SpaceType>,
    spawn_points: Vec<Position>,
    next_spawn_index: usize,
}

impl GameInstance {
    /// Create a new game instance from a room definition.
    pub fn new(
        session_id: String,
        room_def: &RoomDefinition,
    ) -> Result<Self, ContentError> {
        let room = content::resolve_room(room_def)?;
        Ok(Self {
            session_id,
            tick: 0,
            room,
            players: HashMap::new(),
            entities: HashMap::new(),
            space_type: None,
            spawn_points: room_def.spawn_points.clone(),
            next_spawn_index: 0,
        })
    }

    /// Add a player to the game, returning the created Player.
    pub fn add_player(&mut self, player_id: String, username: String) -> Player {
        let spawn = self.next_spawn_point();
        let player = Player {
            id: player_id.clone(),
            username,
            position: spawn,
            health: DEFAULT_HEALTH,
            max_health: DEFAULT_HEALTH,
            symbol: DEFAULT_SYMBOL.to_string(),
        };
        self.players.insert(player_id, player.clone());
        player
    }

    /// Remove a player from the game. Returns the removed player if found.
    pub fn remove_player(&mut self, player_id: &str) -> Option<Player> {
        self.players.remove(player_id)
    }

    /// Attempt to move a player in a direction. Returns Ok(new_position) or Err(reason).
    pub fn move_player(
        &mut self,
        player_id: &str,
        direction: Direction,
    ) -> Result<Position, MoveError> {
        let player = self
            .players
            .get(player_id)
            .ok_or(MoveError::PlayerNotFound)?;

        let current = player.position;
        let new_pos = apply_direction(current, direction);

        // Bounds check
        if new_pos.x < 0
            || new_pos.y < 0
            || new_pos.x >= self.room.width as i32
            || new_pos.y >= self.room.height as i32
        {
            return Err(MoveError::OutOfBounds);
        }

        // Tile walkability check
        let tile = self.get_tile(new_pos.x, new_pos.y)
            .ok_or(MoveError::OutOfBounds)?;
        if !tile.walkable {
            return Err(MoveError::NotWalkable);
        }

        // Apply the move
        if let Some(player) = self.players.get_mut(player_id) {
            player.position = new_pos;
        }

        Ok(new_pos)
    }

    /// Get a snapshot of the current game state.
    pub fn snapshot(&self) -> GameState {
        GameState {
            session_id: self.session_id.clone(),
            tick: self.tick,
            room: self.room.clone(),
            players: self.players.clone(),
            entities: self.entities.clone(),
        }
    }

    /// Advance the tick counter.
    pub fn advance_tick(&mut self) {
        self.tick += 1;
    }

    /// Get the number of players currently in the game.
    pub fn player_count(&self) -> u32 {
        self.players.len() as u32
    }

    /// Get a tile at the given coordinates.
    fn get_tile(&self, x: i32, y: i32) -> Option<&Tile> {
        if x < 0 || y < 0 {
            return None;
        }
        self.room
            .tiles
            .get(y as usize)
            .and_then(|row| row.get(x as usize))
    }

    /// Get the next spawn point, cycling through available points.
    fn next_spawn_point(&mut self) -> Position {
        if self.spawn_points.is_empty() {
            // Fallback: center of the room
            return Position {
                x: self.room.width as i32 / 2,
                y: self.room.height as i32 / 2,
            };
        }
        let point = self.spawn_points[self.next_spawn_index];
        self.next_spawn_index = (self.next_spawn_index + 1) % self.spawn_points.len();
        point
    }
}

/// Apply a direction to a position, returning the new position.
fn apply_direction(pos: Position, dir: Direction) -> Position {
    match dir {
        Direction::Up => Position {
            x: pos.x,
            y: pos.y - 1,
        },
        Direction::Down => Position {
            x: pos.x,
            y: pos.y + 1,
        },
        Direction::Left => Position {
            x: pos.x - 1,
            y: pos.y,
        },
        Direction::Right => Position {
            x: pos.x + 1,
            y: pos.y,
        },
    }
}

/// Errors from attempting a move.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MoveError {
    PlayerNotFound,
    OutOfBounds,
    NotWalkable,
}

impl std::fmt::Display for MoveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            MoveError::PlayerNotFound => write!(f, "player not found"),
            MoveError::OutOfBounds => write!(f, "move would go out of bounds"),
            MoveError::NotWalkable => write!(f, "target tile is not walkable"),
        }
    }
}

impl std::error::Error for MoveError {}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_test_room_def() -> RoomDefinition {
        // 5x3 room:
        // #####
        // #.+.#
        // #####
        RoomDefinition {
            id: "test".to_string(),
            name: "Test Room".to_string(),
            width: 5,
            height: 3,
            description: None,
            space_type: None,
            tiles: vec![
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
                vec!["#".into(), ".".into(), "+".into(), ".".into(), "#".into()],
                vec!["#".into(), "#".into(), "#".into(), "#".into(), "#".into()],
            ],
            spawn_points: vec![Position { x: 1, y: 1 }, Position { x: 3, y: 1 }],
            entities: vec![],
            exits: vec![],
        }
    }

    #[test]
    fn test_new_game_instance() {
        let def = make_test_room_def();
        let game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        assert_eq!(game.session_id, "s-1");
        assert_eq!(game.tick, 0);
        assert_eq!(game.room.width, 5);
        assert_eq!(game.room.height, 3);
        assert!(game.players.is_empty());
    }

    #[test]
    fn test_add_player_spawns_at_first_point() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        let p = game.add_player("p1".to_string(), "Alice".to_string());
        assert_eq!(p.position, Position { x: 1, y: 1 });
        assert_eq!(p.username, "Alice");
        assert_eq!(p.health, DEFAULT_HEALTH);
        assert_eq!(p.symbol, "@");
    }

    #[test]
    fn test_add_player_cycles_spawn_points() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        let p1 = game.add_player("p1".to_string(), "Alice".to_string());
        let p2 = game.add_player("p2".to_string(), "Bob".to_string());
        let p3 = game.add_player("p3".to_string(), "Carol".to_string());
        assert_eq!(p1.position, Position { x: 1, y: 1 });
        assert_eq!(p2.position, Position { x: 3, y: 1 });
        assert_eq!(p3.position, Position { x: 1, y: 1 }); // cycles
    }

    #[test]
    fn test_remove_player() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        game.add_player("p1".to_string(), "Alice".to_string());
        assert_eq!(game.player_count(), 1);
        let removed = game.remove_player("p1");
        assert!(removed.is_some());
        assert_eq!(game.player_count(), 0);
    }

    #[test]
    fn test_move_player_right() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        game.add_player("p1".to_string(), "Alice".to_string());
        // Player starts at (1,1), move right to (2,1) which is a door
        let new_pos = game.move_player("p1", Direction::Right).expect("move right");
        assert_eq!(new_pos, Position { x: 2, y: 1 });
        assert_eq!(game.players["p1"].position, Position { x: 2, y: 1 });
    }

    #[test]
    fn test_move_player_into_wall() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        game.add_player("p1".to_string(), "Alice".to_string());
        // Player at (1,1), move up into wall at (1,0)
        let result = game.move_player("p1", Direction::Up);
        assert_eq!(result, Err(MoveError::NotWalkable));
        // Position unchanged
        assert_eq!(game.players["p1"].position, Position { x: 1, y: 1 });
    }

    #[test]
    fn test_move_nonexistent_player() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        let result = game.move_player("nobody", Direction::Up);
        assert_eq!(result, Err(MoveError::PlayerNotFound));
    }

    #[test]
    fn test_snapshot() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        game.add_player("p1".to_string(), "Alice".to_string());
        game.advance_tick();

        let snap = game.snapshot();
        assert_eq!(snap.session_id, "s-1");
        assert_eq!(snap.tick, 1);
        assert!(snap.players.contains_key("p1"));
    }

    #[test]
    fn test_advance_tick() {
        let def = make_test_room_def();
        let mut game = GameInstance::new("s-1".to_string(), &def).expect("create game");
        assert_eq!(game.tick, 0);
        game.advance_tick();
        assert_eq!(game.tick, 1);
        game.advance_tick();
        assert_eq!(game.tick, 2);
    }

    #[test]
    fn test_apply_direction() {
        let pos = Position { x: 5, y: 5 };
        assert_eq!(apply_direction(pos, Direction::Up), Position { x: 5, y: 4 });
        assert_eq!(apply_direction(pos, Direction::Down), Position { x: 5, y: 6 });
        assert_eq!(apply_direction(pos, Direction::Left), Position { x: 4, y: 5 });
        assert_eq!(apply_direction(pos, Direction::Right), Position { x: 6, y: 5 });
    }
}
