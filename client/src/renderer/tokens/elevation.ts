/**
 * Elevation tokens for Swords of Survival.
 *
 * Shadow depths, cast shadow angles, and z-layer offsets
 * for the 3/4 axonometric view depth effect.
 * The board is rendered with a slight top-down-forward perspective,
 * so elevation affects both visual layering and shadow casting.
 */

// ─── Z-Layer Offsets ─────────────────────────────────────────────────────────

/**
 * Logical z-layer indices for rendering order.
 * Higher values render on top. Used by PixiJS sortableChildren / zIndex.
 */
export const zLayer = {
  /** Ground-level tiles (floor, water, lava). */
  terrain: 0,
  /** Items lying on the ground. */
  groundItem: 10,
  /** Wall tops, door frames — elevated terrain. */
  wallTop: 20,
  /** Entities (NPCs, creatures). */
  entity: 30,
  /** Player characters. */
  player: 40,
  /** In-world effects (projectiles, spell FX). */
  effect: 50,
  /** Floating text (damage numbers, names). */
  worldText: 60,
  /** HUD overlay layer (drawn above the board). */
  hudOverlay: 100,
} as const;

export type ZLayer = typeof zLayer;

// ─── Shadow Depths ───────────────────────────────────────────────────────────

/**
 * Shadow parameters for elevation levels.
 * offsetX/offsetY in pixels (at 1x tile scale), blur in pixels, opacity 0–1.
 * The 3/4 view casts shadows down and slightly right.
 */
export const shadow = {
  /** No elevation — flat on the ground. */
  none: {
    offsetX: 0,
    offsetY: 0,
    blur: 0,
    opacity: 0,
  },
  /** Low elevation — ground items, subtle relief. */
  low: {
    offsetX: 1,
    offsetY: 2,
    blur: 2,
    opacity: 0.3,
  },
  /** Medium elevation — entities, interactive objects. */
  medium: {
    offsetX: 2,
    offsetY: 4,
    blur: 4,
    opacity: 0.4,
  },
  /** High elevation — player, walls, prominent elements. */
  high: {
    offsetX: 3,
    offsetY: 6,
    blur: 6,
    opacity: 0.5,
  },
  /** Floating — tooltips, modal overlays. */
  floating: {
    offsetX: 4,
    offsetY: 8,
    blur: 12,
    opacity: 0.6,
  },
} as const;

export type Shadow = typeof shadow;

// ─── Cast Shadow Angle ───────────────────────────────────────────────────────

/**
 * Global light direction for the 3/4 axonometric view.
 * Angle in degrees from top-center, clockwise.
 * 135° = light from upper-left, shadow toward lower-right.
 */
export const castShadow = {
  /** Light angle in degrees (0 = directly above, 135 = upper-left). */
  angleDeg: 135,
  /** Shadow color (dark, semi-transparent). */
  color: "#000000",
  /** Maximum shadow length as fraction of tile size. */
  maxLengthRatio: 0.4,
} as const;

export type CastShadow = typeof castShadow;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All elevation tokens collected. */
export const elevationTokens = {
  zLayer,
  shadow,
  castShadow,
} as const;

export type ElevationTokens = typeof elevationTokens;
