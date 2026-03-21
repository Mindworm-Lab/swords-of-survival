/**
 * Deformation tokens for Swords of Survival.
 *
 * Peripheral tile displacement intensity, falloff curve parameters,
 * max displacement, and safe center radius. These drive the 3/4
 * axonometric board's peripheral deformation effect where tiles
 * at the edges of the viewport warp slightly for depth feel.
 */

// ─── Displacement Parameters ─────────────────────────────────────────────────

/**
 * Maximum peripheral tile displacement in pixels.
 * Tiles at the viewport edge can be shifted by up to this amount.
 */
export const maxDisplacement = {
  /** Horizontal displacement at viewport edge (px). */
  x: 8,
  /** Vertical displacement at viewport edge (px). */
  y: 12,
} as const;

export type MaxDisplacement = typeof maxDisplacement;

// ─── Falloff Curve ───────────────────────────────────────────────────────────

/**
 * Falloff curve controlling how displacement increases from center to edge.
 * displacement = maxDisplacement * pow(normalizedDistance, exponent)
 * where normalizedDistance = 0 at center, 1 at viewport edge.
 */
export const falloff = {
  /** Exponent for the falloff power curve. Higher = displacement concentrated at edges. */
  exponent: 2.5,
  /** Easing function type (for reference / future use). */
  curveType: "power" as const,
} as const;

export type Falloff = typeof falloff;

// ─── Safe Center Radius ──────────────────────────────────────────────────────

/**
 * The radius (as a fraction of viewport half-size, 0–1) within which
 * NO deformation is applied. Tiles inside this region render at their
 * true grid positions. This prevents disorientation around the player.
 */
export const safeCenterRadius = {
  /** Fraction of viewport half-width/height that is deformation-free. */
  fraction: 0.35,
  /** Transition zone width (fraction) — smooth blend from 0 to full deformation. */
  transitionZone: 0.15,
} as const;

export type SafeCenterRadius = typeof safeCenterRadius;

// ─── Axonometric Skew ────────────────────────────────────────────────────────

/**
 * Additional parameters for the 3/4 axonometric tilt that works
 * in concert with peripheral deformation.
 */
export const axonometricSkew = {
  /** Vertical compression ratio (1.0 = no compression, 0.5 = half height). */
  verticalCompression: 0.75,
  /** Horizontal skew angle in degrees (0 = no skew). */
  skewAngleDeg: 0,
} as const;

export type AxonometricSkew = typeof axonometricSkew;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All deformation tokens collected. */
export const deformationTokens = {
  maxDisplacement,
  falloff,
  safeCenterRadius,
  axonometricSkew,
} as const;

export type DeformationTokens = typeof deformationTokens;
