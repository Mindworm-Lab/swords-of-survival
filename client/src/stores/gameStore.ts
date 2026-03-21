/**
 * @module gameStore
 *
 * Zustand game store using the external (vanilla) store pattern.
 *
 * The vanilla store (`gameStore`) is the primary API — the PixiJS scene runtime
 * subscribes to it directly via `gameStore.subscribe()` and reads via
 * `gameStore.getState()`. No React dependency required.
 *
 * The React hook wrapper (`useGameStore`) is provided for UI chrome components
 * that need reactive re-renders via selector subscriptions.
 *
 * Design rationale:
 * - External store keeps the scene runtime decoupled from React reconciliation.
 * - Typed state interface enforces exhaustive handling of all state slices.
 * - Actions are methods on the store state for co-location and discoverability.
 * - `reset()` returns to initial state on disconnect/leave — no stale data leaks.
 */

import { createStore } from "zustand/vanilla";
import { useStore } from "zustand/react";

import type {
  Direction,
  GameState,
  Position,
  SessionInfo,
  SpaceType,
} from "@swords-of-survival/protocol";

// ─── State Types ─────────────────────────────────────────────────────────────

/** WebSocket connection status. */
export type ConnectionStatus = "disconnected" | "connecting" | "connected";

/** Current connection state with optional error context. */
export interface ConnectionState {
  readonly status: ConnectionStatus;
  readonly error: string | null;
}

/** Hub-and-spoke space context — which space the player currently occupies. */
export interface SpaceContext {
  readonly spaceType: SpaceType | null;
  readonly spaceId: string | null;
}

/** Immediate feedback from the server for a move attempt. */
export interface MoveResult {
  readonly accepted: boolean;
  readonly position: Position;
  readonly direction: Direction;
  readonly reason?: string | undefined;
}

// ─── Store Interface ─────────────────────────────────────────────────────────

/** Complete game store state — data slices + action methods. */
export interface GameStoreState {
  // ── Data slices ──
  readonly connectionState: ConnectionState;
  readonly currentPlayerId: string | null;
  readonly gameState: GameState | null;
  readonly sessionInfo: SessionInfo | null;
  readonly spaceContext: SpaceContext;
  readonly lastMoveResult: MoveResult | null;

  // ── Actions ──
  /** Update connection status and optional error message. */
  readonly setConnectionState: (
    status: ConnectionStatus,
    error?: string,
  ) => void;
  /** Replace the full game state snapshot from a state_update message. */
  readonly setGameState: (state: GameState) => void;
  /** Store session metadata from session_created/session_joined messages. */
  readonly setSessionInfo: (info: SessionInfo) => void;
  /** Set the player's server-assigned ID. */
  readonly setCurrentPlayerId: (id: string) => void;
  /** Update the player's current space context (hub or spoke). */
  readonly setSpaceContext: (spaceType: SpaceType, spaceId: string) => void;
  /** Clear space context (e.g., on space_left). */
  readonly clearSpaceContext: () => void;
  /** Store the latest move result feedback from the server. */
  readonly setMoveResult: (result: MoveResult) => void;
  /** Reset all state to initial values (disconnect, leave session). */
  readonly reset: () => void;
}

// ─── Initial State ───────────────────────────────────────────────────────────

/** Initial data values — separated so `reset()` can reuse them. */
const INITIAL_DATA = {
  connectionState: { status: "disconnected" as const, error: null },
  currentPlayerId: null,
  gameState: null,
  sessionInfo: null,
  spaceContext: { spaceType: null, spaceId: null },
  lastMoveResult: null,
} as const;

// ─── Vanilla Store ───────────────────────────────────────────────────────────

/**
 * The vanilla Zustand store — usable outside React.
 *
 * Scene runtime usage:
 * ```ts
 * import { gameStore } from './stores/gameStore';
 *
 * // Read current state
 * const state = gameStore.getState();
 *
 * // Subscribe to changes
 * const unsub = gameStore.subscribe((state, prevState) => {
 *   if (state.gameState !== prevState.gameState) {
 *     // re-render scene
 *   }
 * });
 * ```
 */
export const gameStore = createStore<GameStoreState>()((set) => ({
  // ── Data slices (initial) ──
  ...INITIAL_DATA,

  // ── Actions ──
  setConnectionState: (status, error) =>
    set({ connectionState: { status, error: error ?? null } }),

  setGameState: (state) => set({ gameState: state }),

  setSessionInfo: (info) => set({ sessionInfo: info }),

  setCurrentPlayerId: (id) => set({ currentPlayerId: id }),

  setSpaceContext: (spaceType, spaceId) =>
    set({ spaceContext: { spaceType, spaceId } }),

  clearSpaceContext: () =>
    set({ spaceContext: { spaceType: null, spaceId: null } }),

  setMoveResult: (result) => set({ lastMoveResult: result }),

  reset: () => set({ ...INITIAL_DATA }),
}));

// ─── React Hook Wrapper ──────────────────────────────────────────────────────

/**
 * React hook for subscribing to game store slices with selectors.
 *
 * Component usage:
 * ```tsx
 * const status = useGameStore((s) => s.connectionState.status);
 * const players = useGameStore((s) => s.gameState?.players);
 * ```
 */
export const useGameStore = <T>(
  selector: (state: GameStoreState) => T,
): T => useStore(gameStore, selector);
