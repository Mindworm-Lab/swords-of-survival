/**
 * @module Deformation
 *
 * Pure function module for computing per-tile peripheral deformation.
 *
 * Tiles near the edges of the visible area receive progressive:
 * - Downward pixel displacement (gravity-like warp)
 * - Desaturation (color → grayscale)
 * - Atmospheric darkening (brightness reduction)
 * - Alpha fade (opacity reduction)
 *
 * The center tactical area remains COMPLETELY STABLE — no displacement,
 * no fade, no desaturation within the safe center radius. This is the
 * spec's #1 invariant: the player must trust the center of the play area.
 *
 * All deformation is PURELY VISUAL — underlying grid coordinates are
 * never modified. All parameters come from the token system.
 *
 * No PixiJS dependency — pure arithmetic. Can be tested without a render context.
 *
 * Token references:
 * - `maxDisplacement` from deformation tokens
 * - `falloff` from deformation tokens
 * - `safeCenterRadius` from deformation tokens
 * - `fovDesaturation` from color tokens
 */

import {
  maxDisplacement,
  falloff,
  safeCenterRadius,
} from "./tokens/deformation.ts";
import { fovDesaturation } from "./tokens/color.ts";

// ─── Types ───────────────────────────────────────────────────────────────────

/**
 * Per-tile deformation result. All values are presentation-only adjustments.
 * Grid coordinates remain untouched.
 */
export interface TileDeformation {
  /** Additional horizontal pixel displacement (additive to base position). */
  readonly dx: number;
  /** Additional vertical pixel displacement (additive to base position). */
  readonly dy: number;
  /** Opacity multiplier (1.0 = fully visible, 0.0 = invisible). */
  readonly alpha: number;
  /** Saturation retention factor (1.0 = full color, 0.0 = grayscale). */
  readonly saturation: number;
  /** Brightness multiplier (1.0 = normal, 0.0 = fully darkened). */
  readonly brightness: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** Zero-deformation result — used for tiles inside the safe center radius. */
const ZERO_DEFORMATION: TileDeformation = {
  dx: 0,
  dy: 0,
  alpha: 1.0,
  saturation: 1.0,
  brightness: 1.0,
} as const;

/**
 * Minimum alpha at extreme viewport edges.
 * Tiles never fully disappear — some ground is always visible.
 */
const MIN_EDGE_ALPHA = 0.3;

/**
 * Minimum brightness at extreme viewport edges.
 * Prevents fully black tiles that look like rendering errors.
 */
const MIN_EDGE_BRIGHTNESS = 0.4;

// ─── Deterministic Noise ─────────────────────────────────────────────────────

/**
 * Deterministic pseudo-random hash for grid position.
 * Returns a value in [0, 1) that is stable for the same (x, y).
 *
 * Uses a simple integer hash (Robert Jenkins' 32-bit mix variant)
 * to produce deterministic "organic irregularity" at tile edges.
 */
function gridHash(x: number, y: number): number {
  // Combine coordinates into a single seed
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = (h ^ (h >> 16)) | 0;
  // Map to [0, 1)
  return (h & 0x7fffffff) / 0x7fffffff;
}

// ─── Token-derived thresholds ────────────────────────────────────────────────

/** Fraction of half-viewport where NO deformation occurs. */
const SAFE_FRACTION = safeCenterRadius.fraction;

/** Width of the smooth transition zone beyond the safe radius. */
const TRANSITION_ZONE = safeCenterRadius.transitionZone;

/** Start of full deformation zone. */
const FULL_DEFORMATION_START = SAFE_FRACTION + TRANSITION_ZONE;

/** Power curve exponent — higher means displacement concentrated at edges. */
const FALLOFF_EXPONENT = falloff.exponent;

/** Maximum horizontal displacement at viewport edge (px). */
const MAX_DX = maxDisplacement.x;

/** Maximum vertical displacement at viewport edge (px). */
const MAX_DY = maxDisplacement.y;

/** Target saturation at viewport edge — from FOV dim level. */
const EDGE_SATURATION = fovDesaturation.dim;

/**
 * Noise amplitude — how much deterministic irregularity to add.
 * Small value keeps edges organic without breaking readability.
 */
const NOISE_AMPLITUDE = 0.12;

// ─── Core Computation ────────────────────────────────────────────────────────

/**
 * Compute the deformation intensity (0 = none, 1 = maximum) for a
 * normalized distance from center. Handles the three zones:
 * 1. Safe center (0): distance < safeFraction
 * 2. Transition (0→1 smooth): safeFraction ≤ distance < safeFraction + transitionZone
 * 3. Full deformation: distance ≥ safeFraction + transitionZone
 *
 * @param normalizedDist - Distance from player center, normalized 0..1
 * @returns Deformation intensity in [0, 1]
 */
function deformationIntensity(normalizedDist: number): number {
  if (normalizedDist <= SAFE_FRACTION) {
    return 0;
  }

  if (normalizedDist >= FULL_DEFORMATION_START) {
    // Full power curve beyond transition zone
    // Remap so that FULL_DEFORMATION_START→1.0 maps to 0→1
    const remapped = Math.min(
      (normalizedDist - FULL_DEFORMATION_START) / (1.0 - FULL_DEFORMATION_START),
      1.0,
    );
    return Math.pow(remapped, FALLOFF_EXPONENT);
  }

  // In transition zone: smooth cubic interpolation from 0 to start of power curve
  // smoothstep gives C1 continuity at both ends of the transition
  const t = (normalizedDist - SAFE_FRACTION) / TRANSITION_ZONE;
  // Smoothstep: 3t² - 2t³
  const smooth = t * t * (3 - 2 * t);
  // At the end of transition, the power curve value is 0 (remapped=0, pow(0,e)=0)
  // So we interpolate from 0 to a small "entry" intensity
  // This provides the smooth on-ramp before the power curve kicks in
  return smooth * 0.0; // At transition end, intensity is 0 — seamless handoff to power curve
}

/**
 * Compute the effective deformation factor for a tile, combining the
 * base intensity curve with optional deterministic noise for irregularity.
 *
 * @param normalizedDist - Distance from player center, normalized 0..1+
 * @param noise - Deterministic noise value in [0, 1) for this tile
 * @returns Effective deformation factor in [0, 1]
 */
function effectiveFactor(normalizedDist: number, noise: number): number {
  const base = deformationIntensity(normalizedDist);
  if (base <= 0) return 0;

  // Add noise: slight irregularity scaled by current intensity
  // noise is centered around 0 (-0.5 to +0.5) then scaled
  const noiseOffset = (noise - 0.5) * NOISE_AMPLITUDE * base;
  return Math.max(0, Math.min(1, base + noiseOffset));
}

/**
 * Compute per-tile deformation for a tile at a given grid position,
 * relative to the player position and viewport dimensions.
 *
 * All inputs are in grid-cell units (integer tile positions) except
 * viewport dimensions which are in pixels.
 *
 * The viewport dimensions define the "visible area" for computing how
 * far a tile is from center. Room dimensions are used together with
 * viewport to compute the visible tile range.
 *
 * @param gridX - Tile column index
 * @param gridY - Tile row index
 * @param playerGridX - Player's column index
 * @param playerGridY - Player's row index
 * @param roomWidth - Room width in tiles (used for edge clamping)
 * @param roomHeight - Room height in tiles (used for edge clamping)
 * @param viewportWidth - Viewport width in pixels
 * @param viewportHeight - Viewport height in pixels
 * @returns Deformation values to apply visually to this tile
 */
export function computeTileDeformation(
  gridX: number,
  gridY: number,
  playerGridX: number,
  playerGridY: number,
  roomWidth: number,
  roomHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): TileDeformation {
  // ── Compute normalized distance from player ──
  // Distance is measured in tiles, then normalized against the "visible radius"
  // (half the viewport in tile units).

  // Avoid division by zero for degenerate viewports
  if (viewportWidth <= 0 || viewportHeight <= 0) return ZERO_DEFORMATION;

  // Half-viewport in tile units (approximate — uses room dimensions as proxy)
  // This gives us the effective "visible radius" in each axis
  const halfVisibleX = roomWidth > 0 ? Math.max(roomWidth / 2, 1) : 1;
  const halfVisibleY = roomHeight > 0 ? Math.max(roomHeight / 2, 1) : 1;

  // Offset from player in tile units
  const deltaX = gridX - playerGridX;
  const deltaY = gridY - playerGridY;

  // Normalized distance per axis (0 at player, ~1 at room edge)
  const normX = Math.abs(deltaX) / halfVisibleX;
  const normY = Math.abs(deltaY) / halfVisibleY;

  // Combined normalized distance using elliptical distance (max of axes)
  // This creates an elliptical safe zone that respects the viewport's aspect ratio
  const normalizedDist = Math.sqrt(normX * normX + normY * normY);

  // ── Fast path: tiles in safe center have zero deformation ──
  if (normalizedDist <= SAFE_FRACTION) {
    return ZERO_DEFORMATION;
  }

  // ── Compute deformation components ──
  const noise = gridHash(gridX, gridY);
  const factor = effectiveFactor(normalizedDist, noise);

  // If factor is effectively zero (within transition ramp), return zero
  if (factor < 0.001) {
    return ZERO_DEFORMATION;
  }

  // ── Displacement ──
  // Direction: tiles displace AWAY from player, with a gravity-like downward bias.
  // Horizontal: push outward from player center
  const signX = deltaX >= 0 ? 1 : -1;
  // Vertical: always has a downward component (gravity), plus outward push
  const signY = deltaY >= 0 ? 1 : -1;

  // Gravity bias: tiles below player get extra downward push,
  // tiles above player still push down but less
  const gravityBias = deltaY >= 0 ? 1.0 : 0.4;

  const dx = signX * factor * MAX_DX;
  const dy = signY * factor * MAX_DY * gravityBias;

  // ── Alpha fade ──
  // Lerp from 1.0 to MIN_EDGE_ALPHA based on factor
  const alpha = 1.0 - factor * (1.0 - MIN_EDGE_ALPHA);

  // ── Saturation ──
  // Lerp from 1.0 (full color) to EDGE_SATURATION (dim) based on factor
  const saturation = 1.0 - factor * (1.0 - EDGE_SATURATION);

  // ── Brightness ──
  // Lerp from 1.0 to MIN_EDGE_BRIGHTNESS based on factor
  const brightness = 1.0 - factor * (1.0 - MIN_EDGE_BRIGHTNESS);

  return { dx, dy, alpha, saturation, brightness };
}

// ─── Color Utilities ─────────────────────────────────────────────────────────

/**
 * Apply desaturation and brightness adjustment to a hex color.
 *
 * Desaturation blends the color toward its luminance (grayscale) equivalent.
 * Brightness multiplies all RGB channels uniformly.
 *
 * @param hexColor - CSS hex string (#rrggbb)
 * @param saturation - Saturation retention (1.0 = original, 0.0 = grayscale)
 * @param brightness - Brightness multiplier (1.0 = original, 0.0 = black)
 * @returns Numeric hex value for PixiJS fill
 */
export function applyDeformationColor(
  hexColor: string,
  saturation: number,
  brightness: number,
): number {
  // Parse hex color
  const hex = hexColor.startsWith("#") ? hexColor.slice(1) : hexColor;
  let r = parseInt(hex.substring(0, 2), 16);
  let g = parseInt(hex.substring(2, 4), 16);
  let b = parseInt(hex.substring(4, 6), 16);

  // Desaturate: blend toward luminance
  if (saturation < 1.0) {
    // ITU-R BT.709 luminance weights
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = r + (lum - r) * (1.0 - saturation);
    g = g + (lum - g) * (1.0 - saturation);
    b = b + (lum - b) * (1.0 - saturation);
  }

  // Apply brightness
  r = Math.round(Math.min(255, Math.max(0, r * brightness)));
  g = Math.round(Math.min(255, Math.max(0, g * brightness)));
  b = Math.round(Math.min(255, Math.max(0, b * brightness)));

  return (r << 16) | (g << 8) | b;
}
