# Swords of Survival — Protocol Specification

Version: 0.1.0 (Iteration 0)

## Overview

This document defines the WebSocket protocol between the Swords of Survival game server (Rust) and client (TypeScript). It is the canonical interface contract.

**Transport:** JSON over WebSocket at `/ws`  
**Encoding:** UTF-8 JSON text frames  
**Source of truth:** TypeScript types in `protocol/src/types.ts`  
**JSON Schemas:** `protocol/schemas/*.schema.json`

## Message Format

All messages are JSON objects with two required fields:

```json
{
  "type": "<message_tag>",
  "payload": { ... }
}
```

- `type`: String tag identifying the message variant (discriminant for tagged union).
- `payload`: Object containing message-specific data. Empty payloads use `{}`.

## Client → Server Messages

| Type | Payload | Description |
|------|---------|-------------|
| `join` | `{ username: string, sessionId?: string }` | Join an existing session (if `sessionId` provided) or request assignment |
| `move` | `{ direction: "up" \| "down" \| "left" \| "right" }` | Move player one tile in the given direction |
| `action` | `{ action: string, target?: string }` | Perform a game action (attack, interact, use item) |
| `create_session` | `{ username: string, roomId?: string }` | Create a new game session, optionally specifying the room |
| `leave` | `{}` | Leave the current session |
| `ping` | `{}` | Keepalive ping |

### Examples

```json
{ "type": "join", "payload": { "username": "Aragorn", "sessionId": "abc-123" } }
{ "type": "move", "payload": { "direction": "up" } }
{ "type": "action", "payload": { "action": "attack", "target": "skeleton-01" } }
{ "type": "create_session", "payload": { "username": "Gandalf" } }
{ "type": "leave", "payload": {} }
{ "type": "ping", "payload": {} }
```

## Server → Client Messages

| Type | Payload | Description |
|------|---------|-------------|
| `state_update` | `GameState` | Full game state snapshot (sent every tick or on change) |
| `player_joined` | `{ playerId: string, username: string }` | Another player joined the session |
| `player_left` | `{ playerId: string, username: string }` | Another player left the session |
| `session_created` | `SessionInfo` | Confirmation that a new session was created |
| `session_joined` | `SessionInfo` | Confirmation that the player joined a session |
| `error` | `{ code: string, message: string }` | Error response |
| `pong` | `{}` | Keepalive response |

### Error Codes

| Code | Meaning |
|------|---------|
| `invalid_message` | Message could not be parsed or is malformed |
| `session_not_found` | The requested session does not exist |
| `session_full` | The session has reached max players |
| `not_in_session` | Action requires being in a session, but player is not |
| `invalid_move` | Move was rejected (wall, out of bounds, etc.) |
| `unknown_action` | The action type is not recognized |

### Examples

```json
{ "type": "session_created", "payload": { "sessionId": "abc-123", "playerCount": 1, "maxPlayers": 4, "roomId": "starter_room" } }
{ "type": "player_joined", "payload": { "playerId": "p-456", "username": "Legolas" } }
{ "type": "error", "payload": { "code": "session_not_found", "message": "No session with ID 'xyz'" } }
{ "type": "pong", "payload": {} }
```

## Data Types

### Position

```
{ x: integer, y: integer }
```

Integer tile coordinates. Origin `(0, 0)` is top-left. `x` increases rightward, `y` increases downward.

### Direction

```
"up" | "down" | "left" | "right"
```

### TileType

```
"wall" | "floor" | "door" | "water" | "lava"
```

### Tile

```
{
  tileType: TileType,
  symbol: string (1 char),
  walkable: boolean,
  elevation?: number,
  properties?: object
}
```

### Player

```
{
  id: string,
  username: string,
  position: Position,
  health: integer (>= 0),
  maxHealth: integer (>= 1),
  symbol: string (1 char)
}
```

### Entity

```
{
  id: string,
  entityType: string,
  position: Position,
  symbol: string (1 char),
  properties: object
}
```

### Room

```
{
  id: string,
  width: integer (>= 1),
  height: integer (>= 1),
  tiles: Tile[][]     // tiles[y][x], row-major
}
```

### GameState

```
{
  sessionId: string,
  tick: integer (>= 0),
  room: Room,
  players: Record<string, Player>,
  entities: Record<string, Entity>
}
```

### SessionInfo

```
{
  sessionId: string,
  playerCount: integer (>= 0),
  maxPlayers: integer (>= 1),
  roomId: string
}
```

## Synchronization Contract

1. **Server is authoritative.** Clients send input intents; the server validates and applies them.
2. **No client-side prediction** in iteration 0. The client waits for `state_update` to reflect changes.
3. **Full state snapshots.** Each `state_update` contains the complete `GameState`. Delta updates deferred to a future iteration.
4. **Tick-based ordering.** The `tick` field in `GameState` is monotonically increasing. Clients should discard any `state_update` with a tick ≤ their last-seen tick.
5. **Keepalive.** Clients send `ping` periodically; server responds with `pong`. Server may disconnect clients that miss keepalives.

## Cross-Language Implementation

| Concern | TypeScript (Client) | Rust (Server) |
|---------|-------------------|---------------|
| Types | `protocol/src/types.ts` | `server/src/protocol/` (serde structs) |
| Serialization | `JSON.parse` / `JSON.stringify` | `serde_json` |
| Tagged unions | Discriminated union on `type` field | `#[serde(tag = "type", content = "payload")]` enum |
| Validation | Type guards + runtime checks | serde deserialization (invalid JSON → error response) |

Both sides MUST use `camelCase` field names in JSON (matching the TypeScript convention). Rust structs use `#[serde(rename_all = "camelCase")]`.

## Versioning

Iteration 0 has no version negotiation. Future iterations may add a `version` field to the initial handshake. All changes to this protocol must be documented here and reflected in both TypeScript types and Rust structs.
