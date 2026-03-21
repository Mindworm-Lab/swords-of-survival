/**
 * @module network/__tests__/messageHandler.test
 *
 * Tests for the centralized server message dispatcher.
 *
 * Each test resets the Zustand store to initial state, dispatches a specific
 * ServerMessage, and verifies the store was updated correctly.
 *
 * Coverage:
 * - state_update → setGameState
 * - session_created → setSessionInfo + setCurrentPlayerId
 * - session_joined → setSessionInfo + setCurrentPlayerId
 * - move_result (accepted) → setMoveResult
 * - move_result (rejected with reason) → setMoveResult
 * - space_entered → setSpaceContext
 * - space_left → clearSpaceContext
 * - player_joined → console.log (no store mutation)
 * - player_left → console.log (no store mutation)
 * - error → console.error
 * - pong → no-op
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import type {
  ServerMessage,
  GameState,
  SessionInfo,
} from "@swords-of-survival/protocol";
import { handleServerMessage } from "../messageHandler.ts";
import { gameStore } from "../../stores/gameStore.ts";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const MOCK_GAME_STATE: GameState = {
  sessionId: "session-1",
  tick: 42,
  room: {
    id: "room-1",
    width: 3,
    height: 3,
    tiles: [
      [
        { tileType: "wall", symbol: "#", walkable: false },
        { tileType: "floor", symbol: ".", walkable: true },
        { tileType: "wall", symbol: "#", walkable: false },
      ],
      [
        { tileType: "floor", symbol: ".", walkable: true },
        { tileType: "floor", symbol: ".", walkable: true },
        { tileType: "floor", symbol: ".", walkable: true },
      ],
      [
        { tileType: "wall", symbol: "#", walkable: false },
        { tileType: "door", symbol: "+", walkable: true },
        { tileType: "wall", symbol: "#", walkable: false },
      ],
    ],
  },
  players: {
    "player-1": {
      id: "player-1",
      username: "testuser",
      position: { x: 1, y: 1 },
      health: 100,
      maxHealth: 100,
      symbol: "@",
    },
  },
  entities: {},
};

const MOCK_SESSION_INFO: SessionInfo = {
  sessionId: "session-1",
  playerCount: 1,
  maxPlayers: 4,
  roomId: "room-1",
  playerId: "player-1",
};

// ─── Test Suite ──────────────────────────────────────────────────────────────

describe("handleServerMessage", () => {
  beforeEach(() => {
    // Reset store to initial state before each test
    gameStore.getState().reset();
  });

  // ── state_update ──

  it("dispatches state_update to gameStore.setGameState", () => {
    const message: ServerMessage = {
      type: "state_update",
      payload: MOCK_GAME_STATE,
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.gameState).toEqual(MOCK_GAME_STATE);
  });

  // ── session_created ──

  it("dispatches session_created to setSessionInfo AND setCurrentPlayerId", () => {
    const message: ServerMessage = {
      type: "session_created",
      payload: MOCK_SESSION_INFO,
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.sessionInfo).toEqual(MOCK_SESSION_INFO);
    expect(state.currentPlayerId).toBe("player-1");
  });

  // ── session_joined ──

  it("dispatches session_joined to setSessionInfo AND setCurrentPlayerId", () => {
    const joinInfo: SessionInfo = {
      ...MOCK_SESSION_INFO,
      playerCount: 2,
      playerId: "player-2",
    };
    const message: ServerMessage = {
      type: "session_joined",
      payload: joinInfo,
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.sessionInfo).toEqual(joinInfo);
    expect(state.currentPlayerId).toBe("player-2");
  });

  // ── move_result (accepted) ──

  it("dispatches move_result (accepted) to setMoveResult", () => {
    const message: ServerMessage = {
      type: "move_result",
      payload: {
        accepted: true,
        position: { x: 2, y: 1 },
        direction: "right",
      },
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.lastMoveResult).toEqual({
      accepted: true,
      position: { x: 2, y: 1 },
      direction: "right",
      reason: undefined,
    });
  });

  // ── move_result (rejected with reason) ──

  it("dispatches move_result (rejected) to setMoveResult with reason", () => {
    const message: ServerMessage = {
      type: "move_result",
      payload: {
        accepted: false,
        position: { x: 1, y: 1 },
        direction: "up",
        reason: "Blocked by wall",
      },
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.lastMoveResult).toEqual({
      accepted: false,
      position: { x: 1, y: 1 },
      direction: "up",
      reason: "Blocked by wall",
    });
  });

  // ── space_entered ──

  it("dispatches space_entered to setSpaceContext with correct spaceType and spaceId", () => {
    const message: ServerMessage = {
      type: "space_entered",
      payload: {
        spaceId: "hub-main",
        spaceType: "hub",
        playerId: "player-1",
      },
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.spaceContext).toEqual({
      spaceType: "hub",
      spaceId: "hub-main",
    });
  });

  it("dispatches space_entered for spoke spaces", () => {
    const message: ServerMessage = {
      type: "space_entered",
      payload: {
        spaceId: "dungeon-42",
        spaceType: "spoke",
        playerId: "player-1",
      },
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.spaceContext).toEqual({
      spaceType: "spoke",
      spaceId: "dungeon-42",
    });
  });

  // ── space_left ──

  it("dispatches space_left to clearSpaceContext", () => {
    // First enter a space
    gameStore.getState().setSpaceContext("hub", "hub-main");
    expect(gameStore.getState().spaceContext.spaceType).toBe("hub");

    const message: ServerMessage = {
      type: "space_left",
      payload: {
        spaceId: "hub-main",
        playerId: "player-1",
      },
    };

    handleServerMessage(message);

    const state = gameStore.getState();
    expect(state.spaceContext).toEqual({
      spaceType: null,
      spaceId: null,
    });
  });

  // ── player_joined ──

  it("logs player_joined to console (no store mutation)", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const message: ServerMessage = {
      type: "player_joined",
      payload: {
        playerId: "player-2",
        username: "otheruser",
      },
    };

    handleServerMessage(message);

    expect(logSpy).toHaveBeenCalledWith(
      "[Game] Player joined: otheruser (player-2)",
    );
    // Verify no store mutation
    expect(gameStore.getState().gameState).toBeNull();
    expect(gameStore.getState().sessionInfo).toBeNull();

    logSpy.mockRestore();
  });

  // ── player_left ──

  it("logs player_left to console (no store mutation)", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    const message: ServerMessage = {
      type: "player_left",
      payload: {
        playerId: "player-2",
        username: "otheruser",
      },
    };

    handleServerMessage(message);

    expect(logSpy).toHaveBeenCalledWith(
      "[Game] Player left: otheruser (player-2)",
    );

    logSpy.mockRestore();
  });

  // ── error ──

  it("logs error messages to console.error", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const message: ServerMessage = {
      type: "error",
      payload: {
        code: "SESSION_FULL",
        message: "Session is full",
      },
    };

    handleServerMessage(message);

    expect(errorSpy).toHaveBeenCalledWith(
      "[Server Error] SESSION_FULL: Session is full",
    );

    errorSpy.mockRestore();
  });

  // ── pong ──

  it("handles pong as a no-op (no store mutation, no logging)", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const message: ServerMessage = {
      type: "pong",
      payload: {},
    };

    handleServerMessage(message);

    // Verify no side effects
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(gameStore.getState().gameState).toBeNull();
    expect(gameStore.getState().sessionInfo).toBeNull();
    expect(gameStore.getState().currentPlayerId).toBeNull();

    logSpy.mockRestore();
    errorSpy.mockRestore();
  });
});
