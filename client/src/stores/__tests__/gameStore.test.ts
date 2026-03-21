/**
 * @module gameStore.test
 *
 * Tests for the Zustand game store using the vanilla store API.
 * No React hooks are used — all assertions go through gameStore.getState()
 * and gameStore.subscribe() to verify the external-store pattern works
 * correctly for both React components and the PixiJS scene runtime.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { gameStore } from "../gameStore";
import type { GameState, SessionInfo } from "@swords-of-survival/protocol";
import type { MoveResult } from "../gameStore";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const MOCK_GAME_STATE: GameState = {
  sessionId: "session-1",
  tick: 42,
  room: {
    id: "room-1",
    width: 10,
    height: 10,
    tiles: [
      [
        { tileType: "wall", symbol: "#", walkable: false },
        { tileType: "floor", symbol: ".", walkable: true },
      ],
      [
        { tileType: "floor", symbol: ".", walkable: true },
        { tileType: "door", symbol: "+", walkable: true },
      ],
    ],
  },
  players: {
    "player-1": {
      id: "player-1",
      username: "Hero",
      position: { x: 1, y: 1 },
      health: 100,
      maxHealth: 100,
      symbol: "@",
    },
  },
  entities: {
    "entity-1": {
      id: "entity-1",
      entityType: "goblin",
      position: { x: 5, y: 3 },
      symbol: "g",
      properties: { hostile: true },
    },
  },
};

const MOCK_SESSION_INFO: SessionInfo = {
  sessionId: "session-1",
  playerCount: 1,
  maxPlayers: 4,
  roomId: "room-1",
  playerId: "player-1",
};

const MOCK_MOVE_RESULT: MoveResult = {
  accepted: true,
  position: { x: 2, y: 1 },
  direction: "right",
};

const MOCK_REJECTED_MOVE: MoveResult = {
  accepted: false,
  position: { x: 1, y: 1 },
  direction: "up",
  reason: "Blocked by wall",
};

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("gameStore", () => {
  beforeEach(() => {
    // Reset store to initial state before each test
    gameStore.getState().reset();
  });

  // ── Initial state ──

  it("has correct initial state", () => {
    const state = gameStore.getState();

    expect(state.connectionState).toEqual({
      status: "disconnected",
      error: null,
    });
    expect(state.currentPlayerId).toBeNull();
    expect(state.gameState).toBeNull();
    expect(state.sessionInfo).toBeNull();
    expect(state.spaceContext).toEqual({
      spaceType: null,
      spaceId: null,
    });
    expect(state.lastMoveResult).toBeNull();
  });

  // ── setConnectionState ──

  describe("setConnectionState", () => {
    it("updates status to connecting", () => {
      gameStore.getState().setConnectionState("connecting");
      const state = gameStore.getState();

      expect(state.connectionState.status).toBe("connecting");
      expect(state.connectionState.error).toBeNull();
    });

    it("updates status to connected", () => {
      gameStore.getState().setConnectionState("connected");

      expect(gameStore.getState().connectionState.status).toBe("connected");
    });

    it("updates status with error message", () => {
      gameStore.getState().setConnectionState("disconnected", "Connection refused");
      const state = gameStore.getState();

      expect(state.connectionState.status).toBe("disconnected");
      expect(state.connectionState.error).toBe("Connection refused");
    });

    it("clears error when not provided", () => {
      // Set an error first
      gameStore.getState().setConnectionState("disconnected", "Some error");
      expect(gameStore.getState().connectionState.error).toBe("Some error");

      // Update without error — should clear it
      gameStore.getState().setConnectionState("connecting");
      expect(gameStore.getState().connectionState.error).toBeNull();
    });
  });

  // ── setGameState ──

  describe("setGameState", () => {
    it("stores the game state snapshot", () => {
      gameStore.getState().setGameState(MOCK_GAME_STATE);

      const state = gameStore.getState();
      expect(state.gameState).toEqual(MOCK_GAME_STATE);
      expect(state.gameState?.sessionId).toBe("session-1");
      expect(state.gameState?.tick).toBe(42);
      expect(state.gameState?.players["player-1"].username).toBe("Hero");
    });

    it("replaces previous game state", () => {
      gameStore.getState().setGameState(MOCK_GAME_STATE);

      const updated: GameState = { ...MOCK_GAME_STATE, tick: 43 };
      gameStore.getState().setGameState(updated);

      expect(gameStore.getState().gameState?.tick).toBe(43);
    });
  });

  // ── setSessionInfo ──

  describe("setSessionInfo", () => {
    it("stores session info", () => {
      gameStore.getState().setSessionInfo(MOCK_SESSION_INFO);

      const state = gameStore.getState();
      expect(state.sessionInfo).toEqual(MOCK_SESSION_INFO);
      expect(state.sessionInfo?.sessionId).toBe("session-1");
      expect(state.sessionInfo?.playerId).toBe("player-1");
    });
  });

  // ── setCurrentPlayerId ──

  describe("setCurrentPlayerId", () => {
    it("stores the player ID", () => {
      gameStore.getState().setCurrentPlayerId("player-42");

      expect(gameStore.getState().currentPlayerId).toBe("player-42");
    });

    it("overwrites previous player ID", () => {
      gameStore.getState().setCurrentPlayerId("player-1");
      gameStore.getState().setCurrentPlayerId("player-2");

      expect(gameStore.getState().currentPlayerId).toBe("player-2");
    });
  });

  // ── setSpaceContext ──

  describe("setSpaceContext", () => {
    it("sets hub space context", () => {
      gameStore.getState().setSpaceContext("hub", "hub-main");

      const ctx = gameStore.getState().spaceContext;
      expect(ctx.spaceType).toBe("hub");
      expect(ctx.spaceId).toBe("hub-main");
    });

    it("sets spoke space context", () => {
      gameStore.getState().setSpaceContext("spoke", "dungeon-1");

      const ctx = gameStore.getState().spaceContext;
      expect(ctx.spaceType).toBe("spoke");
      expect(ctx.spaceId).toBe("dungeon-1");
    });

    it("overwrites previous space context", () => {
      gameStore.getState().setSpaceContext("hub", "hub-main");
      gameStore.getState().setSpaceContext("spoke", "dungeon-1");

      const ctx = gameStore.getState().spaceContext;
      expect(ctx.spaceType).toBe("spoke");
      expect(ctx.spaceId).toBe("dungeon-1");
    });
  });

  // ── clearSpaceContext ──

  describe("clearSpaceContext", () => {
    it("resets space context to null values", () => {
      gameStore.getState().setSpaceContext("hub", "hub-main");
      gameStore.getState().clearSpaceContext();

      const ctx = gameStore.getState().spaceContext;
      expect(ctx.spaceType).toBeNull();
      expect(ctx.spaceId).toBeNull();
    });
  });

  // ── setMoveResult ──

  describe("setMoveResult", () => {
    it("stores an accepted move result", () => {
      gameStore.getState().setMoveResult(MOCK_MOVE_RESULT);

      const result = gameStore.getState().lastMoveResult;
      expect(result).toEqual(MOCK_MOVE_RESULT);
      expect(result?.accepted).toBe(true);
      expect(result?.direction).toBe("right");
    });

    it("stores a rejected move result with reason", () => {
      gameStore.getState().setMoveResult(MOCK_REJECTED_MOVE);

      const result = gameStore.getState().lastMoveResult;
      expect(result).toEqual(MOCK_REJECTED_MOVE);
      expect(result?.accepted).toBe(false);
      expect(result?.reason).toBe("Blocked by wall");
    });

    it("overwrites previous move result", () => {
      gameStore.getState().setMoveResult(MOCK_MOVE_RESULT);
      gameStore.getState().setMoveResult(MOCK_REJECTED_MOVE);

      expect(gameStore.getState().lastMoveResult?.accepted).toBe(false);
    });
  });

  // ── reset ──

  describe("reset", () => {
    it("clears all state back to initial values", () => {
      // Populate everything
      gameStore.getState().setConnectionState("connected");
      gameStore.getState().setCurrentPlayerId("player-1");
      gameStore.getState().setGameState(MOCK_GAME_STATE);
      gameStore.getState().setSessionInfo(MOCK_SESSION_INFO);
      gameStore.getState().setSpaceContext("hub", "hub-main");
      gameStore.getState().setMoveResult(MOCK_MOVE_RESULT);

      // Verify populated
      expect(gameStore.getState().currentPlayerId).toBe("player-1");
      expect(gameStore.getState().gameState).not.toBeNull();

      // Reset
      gameStore.getState().reset();

      // Verify cleared
      const state = gameStore.getState();
      expect(state.connectionState).toEqual({
        status: "disconnected",
        error: null,
      });
      expect(state.currentPlayerId).toBeNull();
      expect(state.gameState).toBeNull();
      expect(state.sessionInfo).toBeNull();
      expect(state.spaceContext).toEqual({
        spaceType: null,
        spaceId: null,
      });
      expect(state.lastMoveResult).toBeNull();
    });
  });

  // ── Vanilla store subscription ──

  describe("vanilla store subscription", () => {
    it("notifies subscribers on state change", () => {
      const listener = vi.fn();

      const unsub = gameStore.subscribe(listener);

      gameStore.getState().setConnectionState("connecting");

      expect(listener).toHaveBeenCalledTimes(1);
      // Zustand v5 subscribe callback receives (state, prevState)
      const [newState, prevState] = listener.mock.calls[0];
      expect(newState.connectionState.status).toBe("connecting");
      expect(prevState.connectionState.status).toBe("disconnected");

      unsub();
    });

    it("stops notifying after unsubscribe", () => {
      const listener = vi.fn();

      const unsub = gameStore.subscribe(listener);
      gameStore.getState().setConnectionState("connecting");
      expect(listener).toHaveBeenCalledTimes(1);

      unsub();
      gameStore.getState().setConnectionState("connected");
      expect(listener).toHaveBeenCalledTimes(1); // No additional call
    });

    it("supports multiple subscribers independently", () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();

      const unsub1 = gameStore.subscribe(listener1);
      const unsub2 = gameStore.subscribe(listener2);

      gameStore.getState().setCurrentPlayerId("player-1");

      expect(listener1).toHaveBeenCalledTimes(1);
      expect(listener2).toHaveBeenCalledTimes(1);

      unsub1();
      gameStore.getState().setCurrentPlayerId("player-2");

      expect(listener1).toHaveBeenCalledTimes(1); // Unsubscribed
      expect(listener2).toHaveBeenCalledTimes(2); // Still active

      unsub2();
    });

    it("provides current state via getState() at any time", () => {
      expect(gameStore.getState().currentPlayerId).toBeNull();

      gameStore.getState().setCurrentPlayerId("player-99");
      expect(gameStore.getState().currentPlayerId).toBe("player-99");
    });
  });
});
