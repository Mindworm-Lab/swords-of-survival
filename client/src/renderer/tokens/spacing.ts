/**
 * Spacing tokens for Swords of Survival.
 *
 * Board tile cell dimensions, shell padding, HUD margins, gutter sizes,
 * and axonometric tile width/height ratios. All spatial measurements
 * trace back to this file.
 */

// ─── Tile Cell Dimensions ────────────────────────────────────────────────────

/**
 * Base tile cell dimensions in pixels.
 * The axonometric view uses non-square tiles (wider than tall).
 */
export const tileCell = {
  /** Base tile width in pixels. */
  width: 32,
  /** Base tile height in pixels. */
  height: 24,
  /** Width-to-height ratio for axonometric tiles (width / height). */
  aspectRatio: 1.333,
  /** The original iter-0 square cell size (for reference / fallback). */
  legacyCellSize: 20,
} as const;

export type TileCell = typeof tileCell;

// ─── Spacing Scale ───────────────────────────────────────────────────────────

/**
 * General spacing scale in pixels.
 * Geometric progression with ratio ≈ 1.5 from base 4px.
 * Used for padding, margins, gaps throughout the UI.
 */
export const space = {
  /** 2px — hairline gaps, sub-pixel-feeling tightness. */
  xxs: 2,
  /** 4px — tight internal padding (glyph cells). */
  xs: 4,
  /** 6px — compact padding (stat labels, small gutters). */
  sm: 6,
  /** 8px — base spacing unit. */
  md: 8,
  /** 12px — standard padding (panels, cards). */
  lg: 12,
  /** 16px — generous padding (sections, major groups). */
  xl: 16,
  /** 24px — large gaps (between HUD regions). */
  xxl: 24,
  /** 32px — major section separation. */
  xxxl: 32,
  /** 48px — page-level margins. */
  jumbo: 48,
} as const;

export type Space = typeof space;

// ─── Shell & HUD Layout ──────────────────────────────────────────────────────

/**
 * Layout spacing for the React UI shell surrounding the game board.
 */
export const shell = {
  /** Padding between viewport edge and game board. */
  boardPadding: 8,
  /** HUD bar height (top / bottom). */
  hudBarHeight: 48,
  /** Side panel width (inventory, chat). */
  sidePanelWidth: 280,
  /** Gutter between board and side panels. */
  panelGutter: 12,
  /** Minimum board viewport width (below this, hide panels). */
  minBoardWidth: 480,
  /** Minimum board viewport height. */
  minBoardHeight: 320,
} as const;

export type Shell = typeof shell;

// ─── Gutter / Gap Sizes ─────────────────────────────────────────────────────

/**
 * Named gutter/gap sizes for specific layout contexts.
 */
export const gutter = {
  /** Gap between tiles on the board (0 = tiles are adjacent). */
  tile: 0,
  /** Gap between HUD elements in a toolbar row. */
  hudItem: 8,
  /** Gap between items in a list (inventory, chat messages). */
  listItem: 4,
  /** Gap between form fields. */
  formField: 12,
  /** Gap between cards / session entries in lobby. */
  card: 8,
} as const;

export type Gutter = typeof gutter;

// ─── Border Radius ───────────────────────────────────────────────────────────

/**
 * Border radius values for UI elements (not the board itself).
 */
export const borderRadius = {
  /** No rounding — sharp edges (game board tiles). */
  none: 0,
  /** Subtle rounding — buttons, inputs. */
  sm: 3,
  /** Standard rounding — cards, panels. */
  md: 6,
  /** Large rounding — tags, badges. */
  lg: 12,
  /** Pill shape — toggle buttons, status indicators. */
  pill: 9999,
} as const;

export type BorderRadius = typeof borderRadius;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All spacing tokens collected. */
export const spacingTokens = {
  tileCell,
  space,
  shell,
  gutter,
  borderRadius,
} as const;

export type SpacingTokens = typeof spacingTokens;
