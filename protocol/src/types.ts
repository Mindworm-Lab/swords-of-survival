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
export type TileType =
  | "wall"
  | "floor"
  | "door"
  | "water"
  | "lava"
  | "grass"
  | "dirt"
  | "sand"
  | "stone"
  | "bridge"
  | "stairs_up"
  | "stairs_down"
  | "tree"
  | "bush"
  | "road"
  | "cobblestone"
  | "gravel"
  | "swamp"
  | "ice"
  | "snow"
  | "exit_portal";

/** A single tile in the room grid. */
export interface Tile {
  readonly tileType: TileType;
  readonly symbol: string;
  readonly walkable: boolean;
  readonly elevation?: number | undefined;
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
  /** Exit connections to other rooms. */
  readonly exits?: ReadonlyArray<RoomExit> | undefined;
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
  /** The connecting player's assigned ID. */
  readonly playerId: string;
}

// ─── Space Model ─────────────────────────────────────────────────────────────

/** Space types in the hub-and-spoke model. */
export type SpaceType = "hub" | "spoke";

/** Exit types for room connections. */
export type ExitType = "hub_connection" | "spoke_entrance";

/** All valid exit types. */
export const EXIT_TYPES = ["hub_connection", "spoke_entrance"] as const;

/** An exit/connection point in a room that leads to another room. */
export interface RoomExit {
  readonly id: string;
  /** Position of the exit tile in the room grid. */
  readonly position: Position;
  /** The target room ID this exit leads to. */
  readonly targetRoomId: string;
  /** Optional spawn point ID in the target room. */
  readonly targetSpawnId?: string | undefined;
  /** Human-readable label for the exit (e.g., "To Harbor District"). */
  readonly label: string;
  /** Whether this connects hub-to-hub or hub-to-spoke. */
  readonly exitType: ExitType;
}

/** Summary information about a space. */
export interface SpaceInfo {
  readonly spaceId: string;
  readonly spaceType: SpaceType;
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
  | ClientPingMessage
  | ClientSpaceTransitionMessage;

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

export interface ClientSpaceTransitionMessage {
  readonly type: "space_transition";
  readonly payload: {
    readonly targetSpaceId: string;
  };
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
  | ServerPongMessage
  | ServerMoveResultMessage
  | ServerSpaceEnteredMessage
  | ServerSpaceLeftMessage;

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

/** Immediate feedback for a move attempt — sent before state_update broadcast. */
export interface ServerMoveResultMessage {
  readonly type: "move_result";
  readonly payload: {
    /** Whether the move was accepted. */
    readonly accepted: boolean;
    /** Confirmed position (new if accepted, unchanged if rejected). */
    readonly position: Position;
    /** The direction that was attempted. */
    readonly direction: Direction;
    /** Present when accepted is false — explains why the move was rejected. */
    readonly reason?: string | undefined;
  };
}

/** Notification that a player entered a space. */
export interface ServerSpaceEnteredMessage {
  readonly type: "space_entered";
  readonly payload: {
    readonly spaceId: string;
    readonly spaceType: SpaceType;
    readonly playerId: string;
  };
}

/** Notification that a player left a space. */
export interface ServerSpaceLeftMessage {
  readonly type: "space_left";
  readonly payload: {
    readonly spaceId: string;
    readonly playerId: string;
  };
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
  "space_transition",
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
  "move_result",
  "space_entered",
  "space_left",
] as const;

/** All valid directions. */
export const DIRECTIONS = ["up", "down", "left", "right"] as const;

/** All valid tile types. */
export const TILE_TYPES = [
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
] as const;

/** All valid space types. */
export const SPACE_TYPES = ["hub", "spoke"] as const;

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
