/**
 * @module @swords-of-survival/protocol
 *
 * Canonical protocol definitions for Swords of Survival.
 * These types are the SOURCE OF TRUTH — both the Rust server and TypeScript client
 * conform to these definitions. JSON Schema files in /schemas/ mirror these types
 * for cross-language validation.
 *
 * Design principles:
 * - Tagged unions on "type" field for all messages (exhaustive matching)
 * - No `any` — unknown properties use `Record<string, unknown>`
 * - All enums are string literals for JSON serialization clarity
 * - Position uses integer coordinates (tile grid)
 */

// ─── Primitives ──────────────────────────────────────────────────────────────

/** Cardinal movement directions on the tile grid. */
export type Direction = "up" | "down" | "left" | "right";

/** Integer coordinates on the tile grid. Origin (0,0) is top-left. */
export interface Position {
  readonly x: number;
  readonly y: number;
}

/** Tile terrain types. Each maps to a canonical display symbol. */
export type TileType = "wall" | "floor" | "door" | "water" | "lava";

/** A single tile in the room grid. */
export interface Tile {
  readonly tileType: TileType;
  readonly symbol: string;
  readonly walkable: boolean;
  readonly properties?: Record<string, unknown>;
}

// ─── Game Entities ───────────────────────────────────────────────────────────

/** A player in the game world. */
export interface Player {
  readonly id: string;
  readonly username: string;
  readonly position: Position;
  readonly health: number;
  readonly maxHealth: number;
  /** The display symbol for this player (typically "@"). */
  readonly symbol: string;
}

/** A non-player entity in the game world (enemies, items, interactables). */
export interface Entity {
  readonly id: string;
  readonly entityType: string;
  readonly position: Position;
  /** The display symbol for this entity. */
  readonly symbol: string;
  readonly properties: Record<string, unknown>;
}

// ─── Room & Game State ───────────────────────────────────────────────────────

/** A room in the game world — the spatial container for gameplay. */
export interface Room {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** 2D grid of tiles, indexed as tiles[y][x]. Row-major order. */
  readonly tiles: ReadonlyArray<ReadonlyArray<Tile>>;
}

/**
 * Complete game state snapshot sent from server to client.
 * The server is authoritative — this is the canonical state.
 */
export interface GameState {
  readonly sessionId: string;
  /** Monotonically increasing server tick counter. */
  readonly tick: number;
  readonly room: Room;
  /** Players keyed by player ID. */
  readonly players: Record<string, Player>;
  /** Entities keyed by entity ID. */
  readonly entities: Record<string, Entity>;
}

/** Summary information about a game session. */
export interface SessionInfo {
  readonly sessionId: string;
  readonly playerCount: number;
  readonly maxPlayers: number;
  readonly roomId: string;
}

// ─── Client → Server Messages ────────────────────────────────────────────────

/**
 * Messages sent from client to server.
 * Tagged union on the "type" field — exhaustive matching required.
 */
export type ClientMessage =
  | ClientJoinMessage
  | ClientMoveMessage
  | ClientActionMessage
  | ClientCreateSessionMessage
  | ClientLeaveMessage
  | ClientPingMessage;

export interface ClientJoinMessage {
  readonly type: "join";
  readonly payload: {
    readonly username: string;
    readonly sessionId?: string | undefined;
  };
}

export interface ClientMoveMessage {
  readonly type: "move";
  readonly payload: {
    readonly direction: Direction;
  };
}

export interface ClientActionMessage {
  readonly type: "action";
  readonly payload: {
    readonly action: string;
    readonly target?: string | undefined;
  };
}

export interface ClientCreateSessionMessage {
  readonly type: "create_session";
  readonly payload: {
    readonly username: string;
    readonly roomId?: string | undefined;
  };
}

export interface ClientLeaveMessage {
  readonly type: "leave";
  readonly payload: Record<string, never>;
}

export interface ClientPingMessage {
  readonly type: "ping";
  readonly payload: Record<string, never>;
}

// ─── Server → Client Messages ────────────────────────────────────────────────

/**
 * Messages sent from server to client.
 * Tagged union on the "type" field — exhaustive matching required.
 */
export type ServerMessage =
  | ServerStateUpdateMessage
  | ServerPlayerJoinedMessage
  | ServerPlayerLeftMessage
  | ServerSessionCreatedMessage
  | ServerSessionJoinedMessage
  | ServerErrorMessage
  | ServerPongMessage;

export interface ServerStateUpdateMessage {
  readonly type: "state_update";
  readonly payload: GameState;
}

export interface ServerPlayerJoinedMessage {
  readonly type: "player_joined";
  readonly payload: {
    readonly playerId: string;
    readonly username: string;
  };
}

export interface ServerPlayerLeftMessage {
  readonly type: "player_left";
  readonly payload: {
    readonly playerId: string;
    readonly username: string;
  };
}

export interface ServerSessionCreatedMessage {
  readonly type: "session_created";
  readonly payload: SessionInfo;
}

export interface ServerSessionJoinedMessage {
  readonly type: "session_joined";
  readonly payload: SessionInfo;
}

export interface ServerErrorMessage {
  readonly type: "error";
  readonly payload: {
    readonly code: string;
    readonly message: string;
  };
}

export interface ServerPongMessage {
  readonly type: "pong";
  readonly payload: Record<string, never>;
}

// ─── Type Guards ─────────────────────────────────────────────────────────────

/** All valid client message type tags. */
export const CLIENT_MESSAGE_TYPES = [
  "join",
  "move",
  "action",
  "create_session",
  "leave",
  "ping",
] as const;

/** All valid server message type tags. */
export const SERVER_MESSAGE_TYPES = [
  "state_update",
  "player_joined",
  "player_left",
  "session_created",
  "session_joined",
  "error",
  "pong",
] as const;

/** All valid directions. */
export const DIRECTIONS = ["up", "down", "left", "right"] as const;

/** All valid tile types. */
export const TILE_TYPES = ["wall", "floor", "door", "water", "lava"] as const;

/**
 * Type guard: checks if a value is a valid ClientMessage.
 * Validates the "type" tag only — does not deep-validate payload shape.
 */
export function isClientMessage(value: unknown): value is ClientMessage {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj["type"] === "string" &&
    (CLIENT_MESSAGE_TYPES as readonly string[]).includes(obj["type"]) &&
    typeof obj["payload"] === "object" &&
    obj["payload"] !== null
  );
}

/**
 * Type guard: checks if a value is a valid ServerMessage.
 * Validates the "type" tag only — does not deep-validate payload shape.
 */
export function isServerMessage(value: unknown): value is ServerMessage {
  if (typeof value !== "object" || value === null) return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj["type"] === "string" &&
    (SERVER_MESSAGE_TYPES as readonly string[]).includes(obj["type"]) &&
    typeof obj["payload"] === "object" &&
    obj["payload"] !== null
  );
}

/**
 * Exhaustive match helper — use in switch default to ensure all cases handled.
 * If TypeScript reports an error here, a case is missing.
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled discriminant: ${JSON.stringify(value)}`);
}
