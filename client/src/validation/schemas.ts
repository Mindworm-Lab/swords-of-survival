/**
 * @module validation/schemas
 *
 * Zod schemas for all protocol messages. These schemas provide deep structural
 * validation of server→client messages at the WebSocket boundary, replacing
 * the shallow `isServerMessage()` type guard from the protocol package.
 *
 * Design:
 * - Schemas mirror the canonical types in @swords-of-survival/protocol exactly
 * - All server message types validated via a discriminated union on "type"
 * - `parseServerMessage()` is the single entry point for validation
 * - Invalid messages return null with a console.warn — never throw
 *
 * @see protocol/src/types.ts for the source-of-truth type definitions
 */

import { z } from "zod";
import type { ServerMessage } from "@swords-of-survival/protocol";

// ─── Primitives ──────────────────────────────────────────────────────────────

/** Cardinal movement directions on the tile grid. */
export const DirectionSchema = z.enum(["up", "down", "left", "right"]);

/** Integer coordinates on the tile grid. Origin (0,0) is top-left. */
export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

/** Tile terrain types — must match TILE_TYPES in protocol/src/types.ts. */
export const TileTypeSchema = z.enum([
  "wall",
  "floor",
  "door",
  "water",
  "lava",
  "grass",
  "dirt",
  "sand",
  "stone",
  "bridge",
  "stairs_up",
  "stairs_down",
  "tree",
  "bush",
  "road",
  "cobblestone",
  "gravel",
  "swamp",
  "ice",
  "snow",
  "exit_portal",
]);

/** A single tile in the room grid. */
export const TileSchema = z.object({
  tileType: TileTypeSchema,
  symbol: z.string(),
  walkable: z.boolean(),
  properties: z.record(z.string(), z.unknown()).optional(),
  elevation: z.number().optional(),
});

/** Space types in the hub-and-spoke model. */
export const SpaceTypeSchema = z.enum(["hub", "spoke"]);

// ─── Game Entities ───────────────────────────────────────────────────────────

/** A player in the game world. */
export const PlayerSchema = z.object({
  id: z.string(),
  username: z.string(),
  position: PositionSchema,
  health: z.number(),
  maxHealth: z.number(),
  symbol: z.string(),
});

/** A non-player entity in the game world. */
export const EntitySchema = z.object({
  id: z.string(),
  entityType: z.string(),
  position: PositionSchema,
  symbol: z.string(),
  properties: z.record(z.string(), z.unknown()),
});

// ─── Room Exits ──────────────────────────────────────────────────────────────

/** Exit types in the hub-and-spoke model. */
export const ExitTypeSchema = z.enum(["hub_connection", "spoke_entrance"]);

/** An exit point in a room that connects to another room or spoke. */
export const RoomExitSchema = z.object({
  id: z.string(),
  position: PositionSchema,
  targetRoomId: z.string(),
  targetSpawnId: z.string().optional(),
  label: z.string(),
  exitType: ExitTypeSchema,
});

// ─── Room & Game State ───────────────────────────────────────────────────────

/** A room in the game world. */
export const RoomSchema = z.object({
  id: z.string(),
  width: z.number(),
  height: z.number(),
  tiles: z.array(z.array(TileSchema)),
  exits: z.array(RoomExitSchema).optional(),
});

/** Complete game state snapshot. */
export const GameStateSchema = z.object({
  sessionId: z.string(),
  tick: z.number(),
  room: RoomSchema,
  players: z.record(z.string(), PlayerSchema),
  entities: z.record(z.string(), EntitySchema),
});

/** Summary information about a game session. */
export const SessionInfoSchema = z.object({
  sessionId: z.string(),
  playerCount: z.number(),
  maxPlayers: z.number(),
  roomId: z.string(),
  playerId: z.string(),
});

// ─── Server Message Schemas ──────────────────────────────────────────────────

/** state_update: full game state snapshot. */
export const ServerStateUpdateSchema = z.object({
  type: z.literal("state_update"),
  payload: GameStateSchema,
});

/** player_joined: notification that a player entered the session. */
export const ServerPlayerJoinedSchema = z.object({
  type: z.literal("player_joined"),
  payload: z.object({
    playerId: z.string(),
    username: z.string(),
  }),
});

/** player_left: notification that a player left the session. */
export const ServerPlayerLeftSchema = z.object({
  type: z.literal("player_left"),
  payload: z.object({
    playerId: z.string(),
    username: z.string(),
  }),
});

/** session_created: response to create_session with assigned player ID. */
export const ServerSessionCreatedSchema = z.object({
  type: z.literal("session_created"),
  payload: SessionInfoSchema,
});

/** session_joined: response to join with session info. */
export const ServerSessionJoinedSchema = z.object({
  type: z.literal("session_joined"),
  payload: SessionInfoSchema,
});

/** error: server-side error notification. */
export const ServerErrorSchema = z.object({
  type: z.literal("error"),
  payload: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

/** pong: response to client ping. */
export const ServerPongSchema = z.object({
  type: z.literal("pong"),
  payload: z.object({}),
});

/** move_result: immediate feedback for a move attempt. */
export const ServerMoveResultSchema = z.object({
  type: z.literal("move_result"),
  payload: z.object({
    accepted: z.boolean(),
    position: PositionSchema,
    direction: DirectionSchema,
    reason: z.string().optional(),
  }),
});

/** space_entered: notification that a player entered a space. */
export const ServerSpaceEnteredSchema = z.object({
  type: z.literal("space_entered"),
  payload: z.object({
    spaceId: z.string(),
    spaceType: SpaceTypeSchema,
    playerId: z.string(),
  }),
});

/** space_left: notification that a player left a space. */
export const ServerSpaceLeftSchema = z.object({
  type: z.literal("space_left"),
  payload: z.object({
    spaceId: z.string(),
    playerId: z.string(),
  }),
});

// ─── Discriminated Union ─────────────────────────────────────────────────────

/**
 * Discriminated union of all server→client message types.
 * Validates the "type" discriminator and the corresponding payload shape.
 */
export const ServerMessageSchema = z.discriminatedUnion("type", [
  ServerStateUpdateSchema,
  ServerPlayerJoinedSchema,
  ServerPlayerLeftSchema,
  ServerSessionCreatedSchema,
  ServerSessionJoinedSchema,
  ServerErrorSchema,
  ServerPongSchema,
  ServerMoveResultSchema,
  ServerSpaceEnteredSchema,
  ServerSpaceLeftSchema,
]);

// ─── Parsing Function ────────────────────────────────────────────────────────

/**
 * Validate and parse an unknown value as a ServerMessage.
 *
 * Returns the typed message on success, or null on failure.
 * Logs a warning on invalid messages for debugging — never throws.
 *
 * This is the sole entry point for server message validation at the
 * WebSocket boundary. All incoming messages flow through this function
 * before reaching the store or any handler.
 *
 * @param raw - The unknown value to validate (typically from JSON.parse)
 * @returns A fully validated ServerMessage, or null if validation fails
 */
export function parseServerMessage(raw: unknown): ServerMessage | null {
  const result = ServerMessageSchema.safeParse(raw);
  if (result.success) {
    return result.data as ServerMessage;
  }
  console.warn(
    "[Validation] Invalid server message:",
    result.error.message,
    raw,
  );
  return null;
}
