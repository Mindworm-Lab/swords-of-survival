/**
 * @module @swords-of-survival/protocol
 *
 * Barrel export for all protocol types, constants, and type guards.
 * This is the single import point for consumers:
 *
 * ```ts
 * import type { ClientMessage, ServerMessage, GameState } from '@swords-of-survival/protocol';
 * import { isClientMessage, assertNever, DIRECTIONS } from '@swords-of-survival/protocol';
 * ```
 */
export type {
  // Primitives
  Direction,
  Position,
  TileType,
  Tile,

  // Game entities
  Player,
  Entity,

  // Room & state
  Room,
  GameState,
  SessionInfo,

  // Client messages (union + individual)
  ClientMessage,
  ClientJoinMessage,
  ClientMoveMessage,
  ClientActionMessage,
  ClientCreateSessionMessage,
  ClientLeaveMessage,
  ClientPingMessage,

  // Server messages (union + individual)
  ServerMessage,
  ServerStateUpdateMessage,
  ServerPlayerJoinedMessage,
  ServerPlayerLeftMessage,
  ServerSessionCreatedMessage,
  ServerSessionJoinedMessage,
  ServerErrorMessage,
  ServerPongMessage,
} from "./types.js";

export {
  // Constants
  CLIENT_MESSAGE_TYPES,
  SERVER_MESSAGE_TYPES,
  DIRECTIONS,
  TILE_TYPES,

  // Type guards
  isClientMessage,
  isServerMessage,

  // Utilities
  assertNever,
} from "./types.js";
