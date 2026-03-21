/**
 * @module projection.test
 *
 * Unit tests for the axonometric projection module and Camera.
 *
 * These are pure math / logic tests — no PixiJS or DOM required.
 */

import { describe, it, expect } from "vitest";

import {
  gridToScreen,
  gridToScreenCenter,
  screenToGrid,
  screenToGridCell,
  tilePlateVertices,
  roomScreenSize,
  TILE_WIDTH,
  TILE_HEIGHT,
} from "../projection.ts";

import { Camera } from "../Camera.ts";

// ─── Projection Tests ────────────────────────────────────────────────────────

describe("projection", () => {
  describe("constants", () => {
    it("TILE_WIDTH is 32", () => {
      expect(TILE_WIDTH).toBe(32);
    });

    it("TILE_HEIGHT is 24", () => {
      expect(TILE_HEIGHT).toBe(24);
    });
  });

  describe("gridToScreen", () => {
    it("maps origin (0,0) to screen (0,0)", () => {
      const result = gridToScreen(0, 0);
      expect(result.x).toBe(0);
      expect(result.y).toBe(0);
    });

    it("maps (1,0) to (TILE_WIDTH, 0)", () => {
      const result = gridToScreen(1, 0);
      expect(result.x).toBe(TILE_WIDTH);
      expect(result.y).toBe(0);
    });

    it("maps (0,1) to (0, TILE_HEIGHT)", () => {
      const result = gridToScreen(0, 1);
      expect(result.x).toBe(0);
      expect(result.y).toBe(TILE_HEIGHT);
    });

    it("maps (3,5) correctly", () => {
      const result = gridToScreen(3, 5);
      expect(result.x).toBe(3 * TILE_WIDTH);
      expect(result.y).toBe(5 * TILE_HEIGHT);
    });

    it("handles fractional grid positions", () => {
      const result = gridToScreen(1.5, 2.5);
      expect(result.x).toBeCloseTo(1.5 * TILE_WIDTH);
      expect(result.y).toBeCloseTo(2.5 * TILE_HEIGHT);
    });
  });

  describe("gridToScreenCenter", () => {
    it("maps (0,0) to center of first tile", () => {
      const result = gridToScreenCenter(0, 0);
      expect(result.x).toBe(TILE_WIDTH / 2);
      expect(result.y).toBe(TILE_HEIGHT / 2);
    });

    it("maps (1,1) to center of tile at (1,1)", () => {
      const result = gridToScreenCenter(1, 1);
      expect(result.x).toBe(TILE_WIDTH + TILE_WIDTH / 2);
      expect(result.y).toBe(TILE_HEIGHT + TILE_HEIGHT / 2);
    });
  });

  describe("screenToGrid", () => {
    it("maps screen (0,0) to grid (0,0)", () => {
      const result = screenToGrid(0, 0);
      expect(result.col).toBe(0);
      expect(result.row).toBe(0);
    });

    it("maps screen (TILE_WIDTH, 0) to grid (1,0)", () => {
      const result = screenToGrid(TILE_WIDTH, 0);
      expect(result.col).toBe(1);
      expect(result.row).toBe(0);
    });

    it("maps screen (0, TILE_HEIGHT) to grid (0,1)", () => {
      const result = screenToGrid(0, TILE_HEIGHT);
      expect(result.col).toBe(0);
      expect(result.row).toBe(1);
    });

    it("returns fractional values for mid-tile positions", () => {
      const result = screenToGrid(TILE_WIDTH / 2, TILE_HEIGHT / 2);
      expect(result.col).toBeCloseTo(0.5);
      expect(result.row).toBeCloseTo(0.5);
    });
  });

  describe("screenToGrid ↔ gridToScreen round-trip", () => {
    const testCases = [
      [0, 0],
      [1, 0],
      [0, 1],
      [5, 3],
      [10, 15],
      [7, 7],
    ] as const;

    for (const [col, row] of testCases) {
      it(`round-trips (${col}, ${row}) correctly`, () => {
        const screen = gridToScreen(col, row);
        const grid = screenToGrid(screen.x, screen.y);
        expect(grid.col).toBeCloseTo(col);
        expect(grid.row).toBeCloseTo(row);
      });
    }
  });

  describe("screenToGridCell", () => {
    it("floors to the containing cell", () => {
      // Point in the middle of tile (2, 3)
      const px = 2 * TILE_WIDTH + TILE_WIDTH / 2;
      const py = 3 * TILE_HEIGHT + TILE_HEIGHT / 2;
      const result = screenToGridCell(px, py);
      expect(result.col).toBe(2);
      expect(result.row).toBe(3);
    });

    it("floors correctly at tile boundary", () => {
      // Exactly at the start of tile (1, 1)
      const result = screenToGridCell(TILE_WIDTH, TILE_HEIGHT);
      expect(result.col).toBe(1);
      expect(result.row).toBe(1);
    });

    it("floors correctly just before boundary", () => {
      const result = screenToGridCell(TILE_WIDTH - 0.01, TILE_HEIGHT - 0.01);
      expect(result.col).toBe(0);
      expect(result.row).toBe(0);
    });
  });

  describe("tilePlateVertices", () => {
    it("returns 8 numbers (4 vertices × 2 coords)", () => {
      const verts = tilePlateVertices();
      expect(verts).toHaveLength(8);
    });

    it("top edge is narrower than bottom edge (inset)", () => {
      const verts = tilePlateVertices();
      // Top-left x should be > 0 (inset)
      expect(verts[0]).toBeGreaterThan(0);
      // Top-right x should be < TILE_WIDTH (inset)
      expect(verts[2]).toBeLessThan(TILE_WIDTH);
      // Bottom-right x should be TILE_WIDTH (full width)
      expect(verts[4]).toBe(TILE_WIDTH);
      // Bottom-left x should be 0 (full width)
      expect(verts[6]).toBe(0);
    });

    it("top y coords are 0, bottom y coords are TILE_HEIGHT", () => {
      const verts = tilePlateVertices();
      expect(verts[1]).toBe(0); // top-left y
      expect(verts[3]).toBe(0); // top-right y
      expect(verts[5]).toBe(TILE_HEIGHT); // bottom-right y
      expect(verts[7]).toBe(TILE_HEIGHT); // bottom-left y
    });

    it("accepts custom dimensions", () => {
      const verts = tilePlateVertices(64, 48);
      // Bottom-right should use custom width/height
      expect(verts[4]).toBe(64);
      expect(verts[5]).toBe(48);
    });
  });

  describe("roomScreenSize", () => {
    it("computes screen size for a room", () => {
      const size = roomScreenSize(20, 15);
      expect(size.width).toBe(20 * TILE_WIDTH);
      expect(size.height).toBe(15 * TILE_HEIGHT);
    });

    it("handles single-tile room", () => {
      const size = roomScreenSize(1, 1);
      expect(size.width).toBe(TILE_WIDTH);
      expect(size.height).toBe(TILE_HEIGHT);
    });
  });
});

// ─── Camera Tests ────────────────────────────────────────────────────────────

describe("Camera", () => {
  it("can be constructed with defaults", () => {
    const camera = new Camera();
    expect(camera.positionX).toBe(0);
    expect(camera.positionY).toBe(0);
  });

  describe("setViewport", () => {
    it("stores viewport dimensions", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      expect(camera.width).toBe(800);
      expect(camera.height).toBe(600);
    });
  });

  describe("snapToTarget", () => {
    it("immediately sets current position to target", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(200, 150);
      camera.snapToTarget();

      expect(camera.positionX).toBe(200);
      expect(camera.positionY).toBe(150);
    });

    it("produces correct offset to center target in viewport", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(200, 150);
      camera.snapToTarget();

      const offset = camera.getOffset();
      // Offset should center (200, 150) in an 800×600 viewport
      expect(offset.x).toBe(800 / 2 - 200);
      expect(offset.y).toBe(600 / 2 - 150);
    });
  });

  describe("first setTarget auto-snaps", () => {
    it("snaps immediately on first setTarget call", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(300, 200);
      // Should auto-snap (no update needed)
      expect(camera.positionX).toBe(300);
      expect(camera.positionY).toBe(200);
    });

    it("does not auto-snap on subsequent setTarget calls", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(300, 200); // first — auto snaps
      camera.setTarget(500, 400); // second — should NOT snap
      // Position should still be at first target (no update called yet)
      expect(camera.positionX).toBe(300);
      expect(camera.positionY).toBe(200);
    });
  });

  describe("update (smooth lerp)", () => {
    it("moves toward target over time", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(0, 0); // first — auto snap to (0,0)
      camera.setTarget(100, 100); // second — no snap

      // Update with some delta
      camera.update(16);

      // Should have moved toward (100, 100) but not reached it
      expect(camera.positionX).toBeGreaterThan(0);
      expect(camera.positionX).toBeLessThan(100);
      expect(camera.positionY).toBeGreaterThan(0);
      expect(camera.positionY).toBeLessThan(100);
    });

    it("converges to target after many updates", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(0, 0);
      camera.setTarget(100, 50);

      // Simulate ~2 seconds of frames
      for (let i = 0; i < 120; i++) {
        camera.update(16);
      }

      expect(camera.positionX).toBeCloseTo(100, 1);
      expect(camera.positionY).toBeCloseTo(50, 1);
    });

    it("does nothing with zero or negative delta", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(0, 0);
      camera.setTarget(100, 100);

      camera.update(0);
      expect(camera.positionX).toBe(0);

      camera.update(-16);
      expect(camera.positionX).toBe(0);
    });
  });

  describe("getOffset", () => {
    it("centers the camera position in the viewport", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(400, 300);
      camera.snapToTarget();

      const offset = camera.getOffset();
      // Target at (400, 300) in an 800×600 viewport → offset (0, 0)
      expect(offset.x).toBe(0);
      expect(offset.y).toBe(0);
    });

    it("offsets correctly for non-center targets", () => {
      const camera = new Camera();
      camera.setViewport(800, 600);
      camera.setTarget(0, 0);
      camera.snapToTarget();

      const offset = camera.getOffset();
      // Target at origin → board shifts right and down
      expect(offset.x).toBe(400);
      expect(offset.y).toBe(300);
    });
  });
});
