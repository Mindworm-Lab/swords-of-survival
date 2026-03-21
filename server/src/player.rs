/// Player identity and registry — tracks connected players independent of sessions/spaces.
///
/// The `PlayerRegistry` manages player identities across the server. A player
/// exists in the registry from WebSocket connect to disconnect. Their space
/// membership, session membership, and party membership are tracked separately.
use std::collections::HashMap;

/// Connection state of a player.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)]
pub enum ConnectionState {
    /// Player is connected via WebSocket.
    Connected,
    /// Player has disconnected (kept briefly for reconnection window).
    Disconnected,
}

/// A player's identity — independent of session, space, or party.
#[derive(Debug, Clone)]
pub struct PlayerIdentity {
    #[allow(dead_code)]
    pub id: String,
    pub username: String,
    #[allow(dead_code)]
    pub connection_state: ConnectionState,
    /// The space this player is currently in, if any.
    pub current_space_id: Option<String>,
    /// The session/spoke this player is associated with (backward compat).
    pub session_id: Option<String>,
}

/// Manages all connected player identities.
#[derive(Debug, Default)]
pub struct PlayerRegistry {
    players: HashMap<String, PlayerIdentity>,
}

impl PlayerRegistry {
    /// Create a new empty player registry.
    pub fn new() -> Self {
        Self {
            players: HashMap::new(),
        }
    }

    /// Register a new player connection. Returns the created identity.
    pub fn register(&mut self, player_id: String) -> &PlayerIdentity {
        let identity = PlayerIdentity {
            id: player_id.clone(),
            username: String::new(),
            connection_state: ConnectionState::Connected,
            current_space_id: None,
            session_id: None,
        };
        self.players.insert(player_id.clone(), identity);
        self.players.get(&player_id).expect("just inserted")
    }

    /// Deregister a player (on disconnect). Returns the removed identity if found.
    pub fn deregister(&mut self, player_id: &str) -> Option<PlayerIdentity> {
        self.players.remove(player_id)
    }

    /// Get a player identity by ID.
    pub fn get(&self, player_id: &str) -> Option<&PlayerIdentity> {
        self.players.get(player_id)
    }

    /// Get a mutable reference to a player identity.
    pub fn get_mut(&mut self, player_id: &str) -> Option<&mut PlayerIdentity> {
        self.players.get_mut(player_id)
    }

    /// Set the username for a player.
    pub fn set_username(&mut self, player_id: &str, username: String) {
        if let Some(identity) = self.players.get_mut(player_id) {
            identity.username = username;
        }
    }

    /// Check if a player is registered.
    #[allow(dead_code)]
    pub fn contains(&self, player_id: &str) -> bool {
        self.players.contains_key(player_id)
    }

    /// Get the number of registered players.
    #[allow(dead_code)]
    pub fn count(&self) -> usize {
        self.players.len()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_register_player() {
        let mut registry = PlayerRegistry::new();
        let identity = registry.register("p1".to_string());
        assert_eq!(identity.id, "p1");
        assert_eq!(identity.username, "");
        assert_eq!(identity.connection_state, ConnectionState::Connected);
        assert!(identity.current_space_id.is_none());
        assert!(identity.session_id.is_none());
    }

    #[test]
    fn test_deregister_player() {
        let mut registry = PlayerRegistry::new();
        registry.register("p1".to_string());
        assert!(registry.contains("p1"));

        let removed = registry.deregister("p1");
        assert!(removed.is_some());
        assert_eq!(removed.unwrap().id, "p1");
        assert!(!registry.contains("p1"));
    }

    #[test]
    fn test_deregister_nonexistent() {
        let mut registry = PlayerRegistry::new();
        let removed = registry.deregister("nobody");
        assert!(removed.is_none());
    }

    #[test]
    fn test_set_username() {
        let mut registry = PlayerRegistry::new();
        registry.register("p1".to_string());
        registry.set_username("p1", "Alice".to_string());

        let identity = registry.get("p1").unwrap();
        assert_eq!(identity.username, "Alice");
    }

    #[test]
    fn test_get_nonexistent() {
        let registry = PlayerRegistry::new();
        assert!(registry.get("nobody").is_none());
    }

    #[test]
    fn test_count() {
        let mut registry = PlayerRegistry::new();
        assert_eq!(registry.count(), 0);

        registry.register("p1".to_string());
        assert_eq!(registry.count(), 1);

        registry.register("p2".to_string());
        assert_eq!(registry.count(), 2);

        registry.deregister("p1");
        assert_eq!(registry.count(), 1);
    }

    #[test]
    fn test_get_mut_updates() {
        let mut registry = PlayerRegistry::new();
        registry.register("p1".to_string());

        if let Some(identity) = registry.get_mut("p1") {
            identity.current_space_id = Some("hub-1".to_string());
            identity.session_id = Some("s-1".to_string());
        }

        let identity = registry.get("p1").unwrap();
        assert_eq!(identity.current_space_id.as_deref(), Some("hub-1"));
        assert_eq!(identity.session_id.as_deref(), Some("s-1"));
    }
}
