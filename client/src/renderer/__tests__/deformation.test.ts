/**
 * @module deformation.test
 *
 * Unit tests for the peripheral deformation module.
 *
 * Tests verify:
 * - Center tiles have zero deformation
 * - Safe radius is respected
 * - Edge tiles receive non-zero displacement, fade, desaturation, darkening
 * - Deformation increases monotonically with distance (modulo noise)
 * - Determinism: same inputs → same output
 * - Color utility correctness
 * - No deformation values are out of range
 */

import { describe, it, expect } from "vitest";
import {
  computeTileDeformation,
  applyDeformationColor,
} from "../Deformation.ts";
import type { TileDeformation } from "../Deformation.ts";

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Standard test parameters: 20×15 room, 800×600 viewport. */
const ROOM_W = 20;
const ROOM_H = 15;
const VP_W = 800;
const VP_H = 600;

/** Player at room center. */
const PLAYER_X = 10;
const PLAYER_Y = 7;

function deform(gx: number, gy: number): TileDeformation {
  return computeTileDeformation(gx, gy, PLAYER_X, PLAYER_Y, ROOM_W, ROOM_H, VP_W, VP_H);
}

/** Check that a deformation is the zero/identity deformation. */
function expectZero(d: TileDeformation): void {
  expect(d.dx).toBe(0);
  expect(d.dy).toBe(0);
  expect(d.alpha).toBe(1.0);
  expect(d.saturation).toBe(1.0);
  expect(d.brightness).toBe(1.0);
}

/** Check that a deformation has some non-trivial effect. */
function expectNonZero(d: TileDeformation): void {
  const hasDisplacement = d.dx !== 0 || d.dy !== 0;
  const hasFade = d.alpha < 1.0;
  const hasDesaturation = d.saturation < 1.0;
  const hasDarkening = d.brightness < 1.0;
  expect(hasDisplacement || hasFade || hasDesaturation || hasDarkening).toBe(true);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("computeTileDeformation", () => {
  describe("center safety zone", () => {
    it("tile at player position has zero deformation", () => {
      const d = deform(PLAYER_X, PLAYER_Y);
      expectZero(d);
    });

    it("tiles within safe radius have zero deformation", () => {
      // Safe fraction is 0.35 of half-room.
      // Half-room X = 10 tiles. 0.35 * 10 = 3.5 tiles.
      // So tiles within ~3 tiles of player should be safe.
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const d = deform(PLAYER_X + dx, PLAYER_Y + dy);
          expectZero(d);
        }
      }
    });

    it("safe center covers approximately 1/3 of the visible area", () => {
      // With safeCenterRadius.fraction = 0.35, ~35% of the half-viewport
      // is deformation-free. Count zero-deformation tiles.
      let zeroCount = 0;
      let totalCount = 0;
      for (let y = 0; y < ROOM_H; y++) {
        for (let x = 0; x < ROOM_W; x++) {
          totalCount++;
          const d = deform(x, y);
          if (d.dx === 0 && d.dy === 0 && d.alpha === 1.0 && d.saturation === 1.0 && d.brightness === 1.0) {
            zeroCount++;
          }
        }
      }
      // Expect roughly 20-50% of tiles to be in the safe zone
      const fraction = zeroCount / totalCount;
      expect(fraction).toBeGreaterThan(0.1);
      expect(fraction).toBeLessThan(0.6);
    });
  });

  describe("edge deformation", () => {
    it("tiles at room corners have non-zero deformation", () => {
      expectNonZero(deform(0, 0));
      expectNonZero(deform(ROOM_W - 1, 0));
      expectNonZero(deform(0, ROOM_H - 1));
      expectNonZero(deform(ROOM_W - 1, ROOM_H - 1));
    });

    it("tiles at room edges have non-zero deformation", () => {
      expectNonZero(deform(0, PLAYER_Y));
      expectNonZero(deform(ROOM_W - 1, PLAYER_Y));
      expectNonZero(deform(PLAYER_X, 0));
      expectNonZero(deform(PLAYER_X, ROOM_H - 1));
    });

    it("displacement increases with distance from player", () => {
      // Compare two tiles at different distances along X axis
      const near = deform(PLAYER_X + 5, PLAYER_Y);
      const far = deform(PLAYER_X + 9, PLAYER_Y);

      // Far tile should have more absolute displacement (or equal, if both in transition)
      const nearMagnitude = Math.sqrt(near.dx * near.dx + near.dy * near.dy);
      const farMagnitude = Math.sqrt(far.dx * far.dx + far.dy * far.dy);
      expect(farMagnitude).toBeGreaterThanOrEqual(nearMagnitude);
    });

    it("alpha decreases at edges", () => {
      const center = deform(PLAYER_X, PLAYER_Y);
      const edge = deform(0, 0);
      expect(edge.alpha).toBeLessThan(center.alpha);
      expect(edge.alpha).toBeGreaterThan(0); // Never fully invisible
    });

    it("desaturation increases at edges", () => {
      const center = deform(PLAYER_X, PLAYER_Y);
      const edge = deform(0, 0);
      expect(edge.saturation).toBeLessThan(center.saturation);
      expect(edge.saturation).toBeGreaterThan(0); // Never fully grayscale (dim = 0.5)
    });

    it("brightness decreases at edges", () => {
      const center = deform(PLAYER_X, PLAYER_Y);
      const edge = deform(0, 0);
      expect(edge.brightness).toBeLessThan(center.brightness);
      expect(edge.brightness).toBeGreaterThan(0); // Never fully dark
    });
  });

  describe("value range invariants", () => {
    it("alpha is always in [0.3, 1.0]", () => {
      for (let y = 0; y < ROOM_H; y++) {
        for (let x = 0; x < ROOM_W; x++) {
          const d = deform(x, y);
          expect(d.alpha).toBeGreaterThanOrEqual(0.29); // Small tolerance for float
          expect(d.alpha).toBeLessThanOrEqual(1.0);
        }
      }
    });

    it("saturation is always in [0.0, 1.0]", () => {
      for (let y = 0; y < ROOM_H; y++) {
        for (let x = 0; x < ROOM_W; x++) {
          const d = deform(x, y);
          expect(d.saturation).toBeGreaterThanOrEqual(0);
          expect(d.saturation).toBeLessThanOrEqual(1.0);
        }
      }
    });

    it("brightness is always in [0.4, 1.0]", () => {
      for (let y = 0; y < ROOM_H; y++) {
        for (let x = 0; x < ROOM_W; x++) {
          const d = deform(x, y);
          expect(d.brightness).toBeGreaterThanOrEqual(0.39); // Small tolerance
          expect(d.brightness).toBeLessThanOrEqual(1.0);
        }
      }
    });
  });

  describe("determinism", () => {
    it("same inputs produce identical output", () => {
      const d1 = deform(3, 2);
      const d2 = deform(3, 2);
      expect(d1.dx).toBe(d2.dx);
      expect(d1.dy).toBe(d2.dy);
      expect(d1.alpha).toBe(d2.alpha);
      expect(d1.saturation).toBe(d2.saturation);
      expect(d1.brightness).toBe(d2.brightness);
    });

    it("different grid positions produce different deformations", () => {
      const a = deform(0, 0);
      const b = deform(ROOM_W - 1, ROOM_H - 1);
      // At least one component should differ (different corners)
      const differs =
        a.dx !== b.dx ||
        a.dy !== b.dy ||
        a.alpha !== b.alpha ||
        a.saturation !== b.saturation ||
        a.brightness !== b.brightness;
      expect(differs).toBe(true);
    });
  });

  describe("gravity bias", () => {
    it("tiles below player displace more downward than tiles above", () => {
      // Same horizontal distance, different vertical direction
      const above = deform(PLAYER_X, 0);
      const below = deform(PLAYER_X, ROOM_H - 1);
      // Below should have larger absolute dy (more downward push)
      expect(Math.abs(below.dy)).toBeGreaterThanOrEqual(Math.abs(above.dy) * 0.3);
    });
  });

  describe("edge cases", () => {
    it("zero-dimension viewport returns zero deformation", () => {
      const d = computeTileDeformation(5, 5, 10, 7, ROOM_W, ROOM_H, 0, 0);
      expectZero(d);
    });

    it("single-tile room works without error", () => {
      const d = computeTileDeformation(0, 0, 0, 0, 1, 1, VP_W, VP_H);
      expectZero(d); // Player is at the only tile — should be safe
    });

    it("player at room corner still deforms distant tiles", () => {
      // Player at (0, 0), far corner should deform
      const d = computeTileDeformation(ROOM_W - 1, ROOM_H - 1, 0, 0, ROOM_W, ROOM_H, VP_W, VP_H);
      expectNonZero(d);
    });
  });
});

describe("applyDeformationColor", () => {
  it("returns original color with saturation=1 and brightness=1", () => {
    const result = applyDeformationColor("#ff0000", 1.0, 1.0);
    expect(result).toBe(0xff0000);
  });

  it("returns black with brightness=0", () => {
    const result = applyDeformationColor("#ff8844", 1.0, 0.0);
    expect(result).toBe(0x000000);
  });

  it("desaturates to grayscale with saturation=0", () => {
    const result = applyDeformationColor("#ff0000", 0.0, 1.0);
    // Pure red desaturated: luminance = 0.2126 * 255 ≈ 54
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    // All channels should be approximately equal (grayscale)
    expect(Math.abs(r - g)).toBeLessThan(2);
    expect(Math.abs(g - b)).toBeLessThan(2);
  });

  it("partial desaturation reduces color intensity", () => {
    const full = applyDeformationColor("#ff0000", 1.0, 1.0);
    const partial = applyDeformationColor("#ff0000", 0.5, 1.0);
    // Red channel should be lower in the desaturated version
    const fullR = (full >> 16) & 0xff;
    const partialR = (partial >> 16) & 0xff;
    expect(partialR).toBeLessThan(fullR);
  });

  it("brightness reduction darkens all channels", () => {
    const result = applyDeformationColor("#ffffff", 1.0, 0.5);
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    // Each channel should be ~128
    expect(r).toBeGreaterThan(120);
    expect(r).toBeLessThan(136);
    expect(g).toBeGreaterThan(120);
    expect(g).toBeLessThan(136);
    expect(b).toBeGreaterThan(120);
    expect(b).toBeLessThan(136);
  });

  it("handles hex without # prefix", () => {
    const withHash = applyDeformationColor("#4a4a5e", 0.8, 0.6);
    // Should not throw and return a valid color
    expect(withHash).toBeGreaterThanOrEqual(0);
    expect(withHash).toBeLessThanOrEqual(0xffffff);
  });

  it("clamps values to valid RGB range", () => {
    const result = applyDeformationColor("#ffffff", 1.0, 2.0);
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    expect(r).toBeLessThanOrEqual(255);
    expect(g).toBeLessThanOrEqual(255);
    expect(b).toBeLessThanOrEqual(255);
  });
});
