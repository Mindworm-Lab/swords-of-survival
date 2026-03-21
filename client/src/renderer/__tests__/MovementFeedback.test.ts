/**
 * @module MovementFeedback.test
 *
 * Unit tests for the MovementFeedback class.
 *
 * Tests cover: initial idle state, anticipation offset direction,
 * confirm/reject state transitions, getAdjacentWalkable logic,
 * edge-of-map handling, and auto-timeout behavior.
 *
 * No PixiJS dependency — MovementFeedback is pure state + math.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MovementFeedback } from "../MovementFeedback.ts";
import type { TileInfo } from "../MovementFeedback.ts";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a simple tile grid for testing. */
function makeTiles(
  rows: readonly (readonly string[])[],
): ReadonlyArray<ReadonlyArray<TileInfo>> {
  return rows.map((row) =>
    row.map((t) => ({ tileType: t })),
  );
}

/**
 * A typical 5x5 room:
 *   ##### 
 *   #...#
 *   #.+.#   (+ = door at 2,2)
 *   #...#
 *   #####
 */
const TYPICAL_TILES = makeTiles([
  ["wall", "wall",  "wall",  "wall",  "wall"],
  ["wall", "floor", "floor", "floor", "wall"],
  ["wall", "floor", "door",  "floor", "wall"],
  ["wall", "floor", "floor", "floor", "wall"],
  ["wall", "wall",  "wall",  "wall",  "wall"],
]);

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("MovementFeedback", () => {
  let fb: MovementFeedback;

  beforeEach(() => {
    vi.useFakeTimers();
    fb = new MovementFeedback();
  });

  afterEach(() => {
    fb.destroy();
    vi.useRealTimers();
  });

  // ── Initial state ──

  describe("initial state", () => {
    it("starts in idle state", () => {
      expect(fb.getState()).toBe("idle");
    });

    it("has zero visual offset", () => {
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBe(0);
      expect(offset.dy).toBe(0);
    });

    it("has zero tint alpha", () => {
      const tint = fb.getGlyphTint();
      expect(tint.alpha).toBe(0);
    });
  });

  // ── Anticipation ──

  describe("anticipateMove", () => {
    it("transitions to anticipating state", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      expect(fb.getState()).toBe("anticipating");
    });

    it("produces positive dx offset for rightward move after update", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(120); // full duration
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBeGreaterThan(0);
      expect(Math.abs(offset.dy)).toBeLessThan(0.01);
    });

    it("produces negative dx offset for leftward move after update", () => {
      fb.anticipateMove("left", { x: 2, y: 2 });
      fb.update(120);
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBeLessThan(0);
      expect(Math.abs(offset.dy)).toBeLessThan(0.01);
    });

    it("produces negative dy offset for upward move after update", () => {
      fb.anticipateMove("up", { x: 2, y: 2 });
      fb.update(120);
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dy).toBeLessThan(0);
      expect(Math.abs(offset.dx)).toBeLessThan(0.01);
    });

    it("produces positive dy offset for downward move after update", () => {
      fb.anticipateMove("down", { x: 2, y: 2 });
      fb.update(120);
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dy).toBeGreaterThan(0);
      expect(Math.abs(offset.dx)).toBeLessThan(0.01);
    });

    it("offset increases over time during anticipation", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(30); // 25% of 120ms
      const early = fb.getPlayerVisualOffset().dx;

      fb.update(90); // remaining
      const late = fb.getPlayerVisualOffset().dx;

      expect(late).toBeGreaterThan(early);
    });
  });

  // ── Confirmation ──

  describe("resolveMoveResult (accepted)", () => {
    it("transitions to confirmed state", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60); // partial anticipation
      fb.resolveMoveResult(true, { x: 3, y: 2 }, "right");
      expect(fb.getState()).toBe("confirmed");
    });

    it("returns to idle after animation completes", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(true, { x: 3, y: 2 }, "right");
      fb.update(200); // well past the 120ms confirm animation
      expect(fb.getState()).toBe("idle");
    });

    it("offset returns to zero after confirmed animation", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(true, { x: 3, y: 2 }, "right");
      fb.update(200);
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBe(0);
      expect(offset.dy).toBe(0);
    });

    it("has green-ish tint during confirmation that fades", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(true, { x: 3, y: 2 }, "right");

      // At start of confirmation, tint alpha should be > 0
      const tintStart = fb.getGlyphTint();
      expect(tintStart.alpha).toBeGreaterThan(0);

      // After animation, tint alpha should be 0
      fb.update(200);
      const tintEnd = fb.getGlyphTint();
      expect(tintEnd.alpha).toBe(0);
    });
  });

  // ── Rejection ──

  describe("resolveMoveResult (rejected)", () => {
    it("transitions to rejected state", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(false, { x: 2, y: 2 }, "right", "wall");
      expect(fb.getState()).toBe("rejected");
    });

    it("returns to idle after rejection animation completes", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(false, { x: 2, y: 2 }, "right", "wall");
      fb.update(300); // well past the 200ms reject animation
      expect(fb.getState()).toBe("idle");
    });

    it("offset returns to zero after rejection", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(false, { x: 2, y: 2 }, "right", "wall");
      fb.update(300);
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBe(0);
      expect(offset.dy).toBe(0);
    });

    it("has red-ish tint during rejection that fades", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(false, { x: 2, y: 2 }, "right", "wall");

      const tintStart = fb.getGlyphTint();
      expect(tintStart.alpha).toBeGreaterThan(0);

      fb.update(300);
      const tintEnd = fb.getGlyphTint();
      expect(tintEnd.alpha).toBe(0);
    });
  });

  // ── Auto-timeout ──

  describe("auto-timeout", () => {
    it("reverts to idle after 2 seconds with no server response", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      expect(fb.getState()).toBe("anticipating");

      // Advance fake timers past 2000ms auto-timeout
      vi.advanceTimersByTime(2100);

      expect(fb.getState()).toBe("idle");
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBe(0);
      expect(offset.dy).toBe(0);
    });

    it("does not timeout if server responds in time", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      fb.resolveMoveResult(true, { x: 3, y: 2 }, "right");

      // Advance past timeout — should not revert (already resolved)
      vi.advanceTimersByTime(2100);
      fb.update(200);
      expect(fb.getState()).toBe("idle"); // from normal animation completion
    });
  });

  // ── getAdjacentWalkable ──

  describe("getAdjacentWalkable", () => {
    it("returns walkable adjacent tiles (floor and door)", () => {
      // Player at center (2,2) which is a door — adjacent tiles:
      // (2,1)=floor, (2,3)=floor, (1,2)=floor, (3,2)=floor
      const walkable = fb.getAdjacentWalkable({ x: 2, y: 2 }, TYPICAL_TILES);
      expect(walkable).toHaveLength(4);

      const coords = walkable.map((p) => `${p.x},${p.y}`);
      expect(coords).toContain("2,1"); // up
      expect(coords).toContain("2,3"); // down
      expect(coords).toContain("1,2"); // left
      expect(coords).toContain("3,2"); // right
    });

    it("excludes wall tiles", () => {
      // Player at (1,1) — adjacent:
      // (1,0)=wall, (1,2)=floor, (0,1)=wall, (2,1)=floor
      const walkable = fb.getAdjacentWalkable({ x: 1, y: 1 }, TYPICAL_TILES);
      expect(walkable).toHaveLength(2);

      const coords = walkable.map((p) => `${p.x},${p.y}`);
      expect(coords).toContain("1,2"); // down = floor
      expect(coords).toContain("2,1"); // right = floor
    });

    it("includes door tiles as walkable", () => {
      // Player at (2,1) — adjacent includes (2,2)=door
      const walkable = fb.getAdjacentWalkable({ x: 2, y: 1 }, TYPICAL_TILES);
      const coords = walkable.map((p) => `${p.x},${p.y}`);
      expect(coords).toContain("2,2"); // door is walkable
    });

    it("excludes water and lava tiles", () => {
      const tilesWithHazards = makeTiles([
        ["floor", "water", "floor"],
        ["lava",  "floor", "floor"],
        ["floor", "floor", "floor"],
      ]);

      const walkable = fb.getAdjacentWalkable({ x: 1, y: 1 }, tilesWithHazards);
      const coords = walkable.map((p) => `${p.x},${p.y}`);

      expect(coords).not.toContain("1,0"); // water
      expect(coords).not.toContain("0,1"); // lava
      expect(coords).toContain("2,1");     // floor
      expect(coords).toContain("1,2");     // floor
    });

    it("handles top-left corner (0,0) — out-of-bounds neighbors excluded", () => {
      // Player at (0,0) — up and left are out of bounds
      const walkable = fb.getAdjacentWalkable({ x: 0, y: 0 }, TYPICAL_TILES);
      // (0,0) is wall. Right = (1,0) = wall. Down = (0,1) = wall.
      expect(walkable).toHaveLength(0);
    });

    it("handles bottom-right corner — out-of-bounds neighbors excluded", () => {
      // Player at (4,4) — down and right are out of bounds
      const walkable = fb.getAdjacentWalkable({ x: 4, y: 4 }, TYPICAL_TILES);
      // (4,4)=wall. Left = (3,4)=wall. Up = (4,3)=wall.
      expect(walkable).toHaveLength(0);
    });

    it("handles 1x1 grid — all neighbors out of bounds", () => {
      const tinyTiles = makeTiles([["floor"]]);
      const walkable = fb.getAdjacentWalkable({ x: 0, y: 0 }, tinyTiles);
      expect(walkable).toHaveLength(0);
    });

    it("handles empty grid", () => {
      const walkable = fb.getAdjacentWalkable({ x: 0, y: 0 }, []);
      expect(walkable).toHaveLength(0);
    });

    it("caches results in getCachedAdjacentWalkable", () => {
      const walkable = fb.getAdjacentWalkable({ x: 2, y: 2 }, TYPICAL_TILES);
      const cached = fb.getCachedAdjacentWalkable();
      expect(cached).toEqual(walkable);
    });
  });

  // ── Update in idle is no-op ──

  describe("update in idle", () => {
    it("does nothing when state is idle", () => {
      fb.update(100);
      expect(fb.getState()).toBe("idle");
      const offset = fb.getPlayerVisualOffset();
      expect(offset.dx).toBe(0);
      expect(offset.dy).toBe(0);
    });
  });

  // ── destroy ──

  describe("destroy", () => {
    it("resets to idle and clears offset", () => {
      fb.anticipateMove("right", { x: 2, y: 2 });
      fb.update(60);
      expect(fb.getState()).toBe("anticipating");

      fb.destroy();
      expect(fb.getState()).toBe("idle");
      expect(fb.getPlayerVisualOffset().dx).toBe(0);
    });
  });
});
