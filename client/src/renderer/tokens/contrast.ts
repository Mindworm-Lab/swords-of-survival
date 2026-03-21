/**
 * Contrast tokens for Swords of Survival.
 *
 * Foreground/background contrast ratios, readability minimums,
 * and emphasis levels. These ensure glyphs and UI text remain
 * legible across all rendering contexts.
 */

// ─── Minimum Contrast Ratios ─────────────────────────────────────────────────

/**
 * Minimum contrast ratios (WCAG-inspired) for different content types.
 * Values represent the minimum luminance contrast ratio (e.g., 4.5:1).
 */
export const minContrastRatio = {
  /** Body text — WCAG AA standard. */
  bodyText: 4.5,
  /** Large text (>=18px or >=14px bold) — WCAG AA large. */
  largeText: 3.0,
  /** Game board glyphs — tiles can be slightly lower contrast. */
  tileGlyph: 2.5,
  /** Player / entity glyphs — must pop against tiles. */
  entityGlyph: 5.0,
  /** UI interactive elements (buttons, links). */
  interactive: 4.5,
  /** Decorative / ambient elements (no readability requirement). */
  decorative: 1.5,
} as const;

export type MinContrastRatio = typeof minContrastRatio;

// ─── Emphasis Levels ─────────────────────────────────────────────────────────

/**
 * Opacity multipliers for text/glyph emphasis.
 * Applied to the foreground color to create hierarchy.
 * 1.0 = full opacity, lower = more recessive.
 */
export const emphasis = {
  /** Maximum emphasis — primary actions, current player, alerts. */
  high: 1.0,
  /** Standard emphasis — body text, active entities. */
  medium: 0.87,
  /** Reduced emphasis — secondary text, inactive elements. */
  low: 0.6,
  /** Minimal emphasis — disabled, placeholder, out-of-FOV. */
  disabled: 0.38,
  /** Ghost / barely visible — remembered terrain, faint hints. */
  ghost: 0.2,
} as const;

export type Emphasis = typeof emphasis;

// ─── Readability Contexts ────────────────────────────────────────────────────

/**
 * Context-specific readability settings combining contrast and emphasis.
 * Consumers use these named contexts instead of picking raw values.
 */
export const readability = {
  /** HUD overlays drawn on top of the game board. */
  hudOverlay: {
    minContrast: 4.5,
    backgroundOpacity: 0.85,
  },
  /** Tooltip / popover text. */
  tooltip: {
    minContrast: 4.5,
    backgroundOpacity: 0.92,
  },
  /** In-world floating text (damage numbers, names). */
  worldText: {
    minContrast: 3.0,
    backgroundOpacity: 0.0,
  },
} as const;

export type Readability = typeof readability;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All contrast tokens collected. */
export const contrastTokens = {
  minContrastRatio,
  emphasis,
  readability,
} as const;

export type ContrastTokens = typeof contrastTokens;
