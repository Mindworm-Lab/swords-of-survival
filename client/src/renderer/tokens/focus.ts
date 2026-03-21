/**
 * Focus tokens for Swords of Survival.
 *
 * Hover emphasis, selection highlights, cursor marker treatment,
 * and targeted/threatened indicator parameters. These control
 * how the player's attention is directed on the board.
 */

// ─── Hover Emphasis ──────────────────────────────────────────────────────────

/**
 * Visual treatment when hovering over a tile or entity.
 */
export const hover = {
  /** Scale multiplier for the hovered glyph (1.0 = no change). */
  scale: 1.12,
  /** Glow radius in pixels around the hovered element. */
  glowRadius: 4,
  /** Glow color (bright, semi-transparent). */
  glowColor: "#ffffff44",
  /** Brightness boost (additive, 0–1). */
  brightnessBoost: 0.15,
  /** Transition duration to hover state (ms). */
  transitionIn: 80,
  /** Transition duration from hover state (ms). */
  transitionOut: 150,
} as const;

export type Hover = typeof hover;

// ─── Selection Highlight ─────────────────────────────────────────────────────

/**
 * Visual treatment for the currently selected tile or entity.
 */
export const selection = {
  /** Border/outline thickness in pixels around the selected cell. */
  outlineWidth: 2,
  /** Outline color for selected element. */
  outlineColor: "#00ff88",
  /** Outline style: "solid" or "dashed". */
  outlineStyle: "solid" as const,
  /** Pulsing animation — glow oscillation amplitude (0–1). */
  pulseAmplitude: 0.3,
  /** Pulsing frequency in Hz. */
  pulseFrequencyHz: 1.5,
  /** Background tint opacity for the selected cell. */
  backgroundTintOpacity: 0.15,
} as const;

export type Selection = typeof selection;

// ─── Cursor Marker ───────────────────────────────────────────────────────────

/**
 * The player's tile cursor (keyboard-driven cell highlight).
 */
export const cursor = {
  /** Cursor border color. */
  borderColor: "#e0e0ff",
  /** Cursor border width in pixels. */
  borderWidth: 1.5,
  /** Corner bracket length as fraction of cell size (0–0.5). */
  cornerLength: 0.25,
  /** Cursor opacity (0–1). */
  opacity: 0.8,
  /** Blink rate in Hz (0 = no blink). */
  blinkHz: 0,
} as const;

export type Cursor = typeof cursor;

// ─── Targeted Indicator ──────────────────────────────────────────────────────

/**
 * Visual indicator for a targeted entity (e.g., attack target selection).
 */
export const targeted = {
  /** Crosshair / reticle color. */
  reticleColor: "#ff4444",
  /** Reticle line width in pixels. */
  reticleWidth: 1.5,
  /** Reticle size as fraction of cell size (radius). */
  reticleSizeFraction: 0.4,
  /** Rotation speed in degrees/second (spinning reticle). */
  rotationSpeed: 90,
  /** Opacity of the targeting overlay. */
  opacity: 0.9,
} as const;

export type Targeted = typeof targeted;

// ─── Threatened Indicator ────────────────────────────────────────────────────

/**
 * Visual indicator for tiles/entities that are threatened
 * (in danger zone, enemy attack range, hazard area).
 */
export const threatened = {
  /** Tint color overlaid on threatened tiles. */
  tintColor: "#ff000033",
  /** Edge highlight color for the threatened zone border. */
  edgeColor: "#ff4444",
  /** Edge highlight width in pixels. */
  edgeWidth: 1,
  /** Pulsing frequency in Hz for the threat overlay. */
  pulseHz: 2.0,
  /** Pulsing opacity range [min, max]. */
  pulseOpacityRange: [0.1, 0.35] as const,
} as const;

export type Threatened = typeof threatened;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All focus tokens collected. */
export const focusTokens = {
  hover,
  selection,
  cursor,
  targeted,
  threatened,
} as const;

export type FocusTokens = typeof focusTokens;
