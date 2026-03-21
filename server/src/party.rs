/// Party management — groups of players independent of space membership.
///
/// A party is a social grouping: players who intend to play together. Party
/// membership is orthogonal to space membership — a party can exist while its
/// members are in different spaces, and members transition between spaces
/// together when entering a spoke.
use std::collections::HashMap;

use uuid::Uuid;

/// Maximum members per party.
#[allow(dead_code)]
pub const MAX_PARTY_SIZE: usize = 4;

/// A party — a group of players.
#[derive(Debug, Clone)]
#[allow(dead_code)]
pub struct Party {
    pub id: String,
    /// The player who created the party.
    pub leader_id: String,
    /// Ordered list of member player IDs (leader is always first).
    pub member_ids: Vec<String>,
}

impl Party {
    /// Check if a player is a member of this party.
    #[allow(dead_code)]
    pub fn contains(&self, player_id: &str) -> bool {
        self.member_ids.iter().any(|id| id == player_id)
    }

    /// Get the number of members.
    #[allow(dead_code)]
    pub fn size(&self) -> usize {
        self.member_ids.len()
    }

    /// Check if the party is full.
    #[allow(dead_code)]
    pub fn is_full(&self) -> bool {
        self.member_ids.len() >= MAX_PARTY_SIZE
    }
}

/// Error types for party operations.
#[derive(Debug, Clone, PartialEq, Eq)]
#[allow(dead_code)]
pub enum PartyError {
    /// Party not found.
    NotFound,
    /// Party is full.
    Full,
    /// Player is already in a party.
    AlreadyInParty,
    /// Player is not in the specified party.
    NotInParty,
    /// Only the leader can perform this action.
    NotLeader,
}

impl std::fmt::Display for PartyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PartyError::NotFound => write!(f, "party not found"),
            PartyError::Full => write!(f, "party is full"),
            PartyError::AlreadyInParty => write!(f, "already in a party"),
            PartyError::NotInParty => write!(f, "not in this party"),
            PartyError::NotLeader => write!(f, "only the party leader can do this"),
        }
    }
}

impl std::error::Error for PartyError {}

/// Manages all active parties.
#[derive(Debug, Default)]
pub struct PartyManager {
    parties: HashMap<String, Party>,
    /// Reverse lookup: player_id → party_id.
    player_party: HashMap<String, String>,
}

impl PartyManager {
    /// Create a new empty party manager.
    #[allow(dead_code)]
    pub fn new() -> Self {
        Self {
            parties: HashMap::new(),
            player_party: HashMap::new(),
        }
    }

    /// Create a new party with the given player as leader.
    #[allow(dead_code)]
    pub fn create_party(&mut self, leader_id: &str) -> Result<&Party, PartyError> {
        if self.player_party.contains_key(leader_id) {
            return Err(PartyError::AlreadyInParty);
        }

        let party_id = Uuid::new_v4().to_string();
        let party = Party {
            id: party_id.clone(),
            leader_id: leader_id.to_string(),
            member_ids: vec![leader_id.to_string()],
        };

        self.player_party
            .insert(leader_id.to_string(), party_id.clone());
        self.parties.insert(party_id.clone(), party);
        Ok(self.parties.get(&party_id).expect("just inserted"))
    }

    /// Join an existing party.
    #[allow(dead_code)]
    pub fn join_party(
        &mut self,
        player_id: &str,
        party_id: &str,
    ) -> Result<&Party, PartyError> {
        if self.player_party.contains_key(player_id) {
            return Err(PartyError::AlreadyInParty);
        }

        let party = self
            .parties
            .get_mut(party_id)
            .ok_or(PartyError::NotFound)?;

        if party.is_full() {
            return Err(PartyError::Full);
        }

        party.member_ids.push(player_id.to_string());
        self.player_party
            .insert(player_id.to_string(), party_id.to_string());

        Ok(self.parties.get(party_id).expect("just modified"))
    }

    /// Leave a party. If the leader leaves, leadership transfers to next member.
    /// If the last member leaves, the party is dissolved.
    #[allow(dead_code)]
    pub fn leave_party(&mut self, player_id: &str) -> Result<Option<String>, PartyError> {
        let party_id = self
            .player_party
            .remove(player_id)
            .ok_or(PartyError::NotInParty)?;

        let party = self
            .parties
            .get_mut(&party_id)
            .ok_or(PartyError::NotFound)?;

        party.member_ids.retain(|id| id != player_id);

        if party.member_ids.is_empty() {
            // Dissolve the party
            self.parties.remove(&party_id);
            Ok(None)
        } else {
            // Transfer leadership if the leader left
            if party.leader_id == player_id {
                party.leader_id = party.member_ids[0].clone();
            }
            Ok(Some(party_id))
        }
    }

    /// Get a party by ID.
    #[allow(dead_code)]
    pub fn get_party(&self, party_id: &str) -> Option<&Party> {
        self.parties.get(party_id)
    }

    /// Find which party a player is in.
    #[allow(dead_code)]
    pub fn find_player_party(&self, player_id: &str) -> Option<&Party> {
        self.player_party
            .get(player_id)
            .and_then(|pid| self.parties.get(pid))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_create_party() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        assert_eq!(party.leader_id, "p1");
        assert_eq!(party.size(), 1);
        assert!(party.contains("p1"));
    }

    #[test]
    fn test_create_party_already_in_party() {
        let mut mgr = PartyManager::new();
        mgr.create_party("p1").unwrap();
        let result = mgr.create_party("p1");
        assert_eq!(result.unwrap_err(), PartyError::AlreadyInParty);
    }

    #[test]
    fn test_join_party() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();

        let party = mgr.join_party("p2", &party_id).unwrap();
        assert_eq!(party.size(), 2);
        assert!(party.contains("p1"));
        assert!(party.contains("p2"));
    }

    #[test]
    fn test_join_nonexistent_party() {
        let mut mgr = PartyManager::new();
        let result = mgr.join_party("p1", "nonexistent");
        assert_eq!(result.unwrap_err(), PartyError::NotFound);
    }

    #[test]
    fn test_join_full_party() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();

        mgr.join_party("p2", &party_id).unwrap();
        mgr.join_party("p3", &party_id).unwrap();
        mgr.join_party("p4", &party_id).unwrap();

        let result = mgr.join_party("p5", &party_id);
        assert_eq!(result.unwrap_err(), PartyError::Full);
    }

    #[test]
    fn test_leave_party() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();
        mgr.join_party("p2", &party_id).unwrap();

        let result = mgr.leave_party("p2").unwrap();
        assert_eq!(result, Some(party_id.clone()));

        let party = mgr.get_party(&party_id).unwrap();
        assert_eq!(party.size(), 1);
        assert!(!party.contains("p2"));
    }

    #[test]
    fn test_leave_party_leader_transfers() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();
        mgr.join_party("p2", &party_id).unwrap();

        mgr.leave_party("p1").unwrap();
        let party = mgr.get_party(&party_id).unwrap();
        assert_eq!(party.leader_id, "p2");
    }

    #[test]
    fn test_leave_last_member_dissolves() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();

        let result = mgr.leave_party("p1").unwrap();
        assert!(result.is_none());
        assert!(mgr.get_party(&party_id).is_none());
    }

    #[test]
    fn test_leave_not_in_party() {
        let mut mgr = PartyManager::new();
        let result = mgr.leave_party("p1");
        assert_eq!(result.unwrap_err(), PartyError::NotInParty);
    }

    #[test]
    fn test_find_player_party() {
        let mut mgr = PartyManager::new();
        let party = mgr.create_party("p1").unwrap();
        let party_id = party.id.clone();

        let found = mgr.find_player_party("p1").unwrap();
        assert_eq!(found.id, party_id);
        assert!(mgr.find_player_party("nobody").is_none());
    }
}
