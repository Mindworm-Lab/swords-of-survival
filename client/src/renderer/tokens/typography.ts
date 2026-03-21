/**
 * Typography tokens for Swords of Survival.
 *
 * Font families, sizes, weights, and line heights for game glyphs and UI text.
 * Sizes use a geometric scale (ratio ≈ 1.325, close to the plastic number)
 * to ensure perceptually even steps.
 */

// ─── Font Families ───────────────────────────────────────────────────────────

/** Font family stacks. */
export const fontFamily = {
  /** Monospace for game board glyphs and code-like UI. */
  glyph: "'Courier New', 'Courier', monospace",
  /** System UI stack for menus, HUD, chat. */
  ui: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** Display / heading font for titles and splash. */
  display: "'Georgia', 'Times New Roman', serif",
} as const;

export type FontFamily = typeof fontFamily;

// ─── Font Sizes (px) ────────────────────────────────────────────────────────

/**
 * Font sizes on a geometric scale.
 * Base = 14px, ratio ≈ 1.325 (plastic number approximation).
 * Each step: Math.round(base * ratio^n)
 */
export const fontSize = {
  /** 8px — fine print, debug overlays. */
  xxs: 8,
  /** 10px — small captions, stat labels. */
  xs: 10,
  /** 12px — secondary UI text, timestamps. */
  sm: 12,
  /** 14px — base body text. */
  md: 14,
  /** 18px — large body, sub-headings. */
  lg: 18,
  /** 24px — section headings. */
  xl: 24,
  /** 32px — page titles. */
  xxl: 32,
  /** 42px — splash / hero text. */
  xxxl: 42,
} as const;

export type FontSize = typeof fontSize;

// ─── Font Weights ────────────────────────────────────────────────────────────

/** Standard font weights. */
export const fontWeight = {
  /** Light text — decorative use only. */
  light: 300,
  /** Normal body text. */
  regular: 400,
  /** Medium emphasis. */
  medium: 500,
  /** Semi-bold for sub-headings. */
  semibold: 600,
  /** Bold for headings, emphasis, glyph symbols. */
  bold: 700,
} as const;

export type FontWeight = typeof fontWeight;

// ─── Line Heights ────────────────────────────────────────────────────────────

/** Line height multipliers (unitless, relative to font-size). */
export const lineHeight = {
  /** Tight — single-line labels, glyph cells. */
  tight: 1.0,
  /** Compact — HUD elements, stat blocks. */
  compact: 1.25,
  /** Normal — body text, chat messages. */
  normal: 1.5,
  /** Relaxed — long-form descriptions, help text. */
  relaxed: 1.75,
} as const;

export type LineHeight = typeof lineHeight;

// ─── Letter Spacing ──────────────────────────────────────────────────────────

/** Letter spacing in em units. */
export const letterSpacing = {
  /** Tight — dense glyph rendering. */
  tight: -0.02,
  /** Normal — body text. */
  normal: 0,
  /** Wide — headings, labels. */
  wide: 0.04,
  /** Extra wide — all-caps labels, small caps. */
  extraWide: 0.08,
} as const;

export type LetterSpacing = typeof letterSpacing;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All typography tokens collected. */
export const typographyTokens = {
  fontFamily,
  fontSize,
  fontWeight,
  lineHeight,
  letterSpacing,
} as const;

export type TypographyTokens = typeof typographyTokens;
