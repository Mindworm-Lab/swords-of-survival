/**
 * Atmosphere tokens for Swords of Survival.
 *
 * Atmospheric fade distances, fog opacity curves, and ambient color tints.
 * Hub spaces feel warm and welcoming; spoke spaces feel cold and dangerous.
 * These tokens drive post-processing and per-tile atmospheric effects.
 */

// ─── Fog / Fade Distances ────────────────────────────────────────────────────

/**
 * Atmospheric fog parameters.
 * Distances are in tile units from the player.
 */
export const fog = {
  /** Distance (tiles) at which fog begins to appear. */
  startDistance: 6,
  /** Distance (tiles) at which fog reaches full density. */
  endDistance: 12,
  /** Maximum fog opacity (0–1). Even at max distance, some ground is visible. */
  maxOpacity: 0.85,
  /** Fog density curve exponent. 1.0 = linear, >1 = fog thickens faster at distance. */
  curveExponent: 1.5,
} as const;

export type Fog = typeof fog;

// ─── Ambient Tint per Space Type ─────────────────────────────────────────────

/**
 * Ambient tint applied as a color overlay to the entire scene.
 * Blended multiplicatively or additively depending on renderer.
 */
export const ambientTint = {
  hub: {
    /** Warm purple-brown tint for social hub spaces. */
    color: "#2a2040",
    /** Tint intensity (0–1). */
    intensity: 0.15,
  },
  spoke: {
    /** Cold blue tint for dungeon/spoke spaces. */
    color: "#0d1a2a",
    /** Tint intensity (0–1). */
    intensity: 0.2,
  },
} as const;

export type AmbientTint = typeof ambientTint;

// ─── Atmospheric Fade (Vertical Depth) ───────────────────────────────────────

/**
 * Vertical atmospheric perspective for the 3/4 view.
 * Tiles further "back" (higher Y in screen space) are slightly faded
 * to reinforce depth perception.
 */
export const depthFade = {
  /** Maximum opacity reduction for the farthest row (0–1). */
  maxFade: 0.15,
  /** Whether to apply a subtle blue-shift to distant rows. */
  blueShift: true,
  /** Blue-shift amount in degrees (hue rotation). */
  blueShiftDeg: 8,
} as const;

export type DepthFade = typeof depthFade;

// ─── Light Flicker ───────────────────────────────────────────────────────────

/**
 * Ambient light flicker for atmospheric mood.
 * Applied as subtle brightness oscillation.
 */
export const lightFlicker = {
  /** Flicker amplitude — max brightness deviation (0–1 fraction). */
  amplitude: 0.03,
  /** Flicker frequency in Hz. */
  frequencyHz: 2.5,
  /** Whether flicker is active in hub spaces. */
  enabledInHub: false,
  /** Whether flicker is active in spoke spaces. */
  enabledInSpoke: true,
} as const;

export type LightFlicker = typeof lightFlicker;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All atmosphere tokens collected. */
export const atmosphereTokens = {
  fog,
  ambientTint,
  depthFade,
  lightFlicker,
} as const;

export type AtmosphereTokens = typeof atmosphereTokens;
