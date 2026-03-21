/**
 * Color tokens for Swords of Survival.
 *
 * Full color palette covering backgrounds, tile types, entity types, UI chrome,
 * and hub vs spoke space palettes. Desaturation levels for FOV falloff.
 *
 * Every hex value in the project traces back to this file.
 * No magic color strings elsewhere.
 */

// ─── Background & Canvas ─────────────────────────────────────────────────────

/** Core background colors used across the application. */
export const background = {
  /** Primary dark canvas background (was #0d0d1a in renderer.ts / App.css). */
  canvas: "#0d0d1a",
  /** Slightly lighter surface for panels and overlays. */
  surface: "#12122a",
  /** Elevated surface (modals, tooltips). */
  elevated: "#1a1a34",
  /** Scrollbar track background. */
  scrollbarTrack: "#0d0d1a",
  /** Scrollbar thumb. */
  scrollbarThumb: "#2a2a4e",
  /** Text selection background. */
  selection: "#335588",
} as const;

export type Background = typeof background;

// ─── Tile Colors ──────────────────────────────────────────────────────────────

/** Background fill colors for each tile type. */
export const tileBackground = {
  wall: "#4a4a5e",
  floor: "#2a2a3a",
  door: "#b8860b",
  water: "#1a3a6a",
  lava: "#8b2500",
} as const;

export type TileBackground = typeof tileBackground;

/** Symbol (foreground glyph) colors for each tile type. */
export const tileSymbol = {
  wall: "#6a6a7e",
  floor: "#3a3a4a",
  door: "#daa520",
  water: "#4a8ad4",
  lava: "#ff4500",
} as const;

export type TileSymbol = typeof tileSymbol;

// ─── Entity & Player Colors ──────────────────────────────────────────────────

/** Colors for player and entity glyphs on the board. */
export const entity = {
  /** Current (local) player glyph color. */
  currentPlayer: "#00ff88",
  /** Other players' glyph color. */
  otherPlayer: "#ffd700",
  /** Hostile entity glyph color. */
  hostile: "#e06060",
  /** Neutral / NPC entity glyph color. */
  neutral: "#a0a0c0",
  /** Friendly / allied entity glyph color. */
  friendly: "#60c0e0",
  /** Loot / item pickup glyph color. */
  item: "#c0a040",
} as const;

export type EntityColor = typeof entity;

// ─── UI Chrome ───────────────────────────────────────────────────────────────

/** Colors for the React UI shell: menus, HUD, buttons, text. */
export const ui = {
  /** Primary text color. */
  textPrimary: "#e0e0ff",
  /** Secondary / muted text. */
  textSecondary: "#8888aa",
  /** Disabled text / inactive elements. */
  textDisabled: "#555570",
  /** Primary accent (buttons, links, active states). */
  accent: "#4a8ad4",
  /** Success / confirmation. */
  success: "#00ff88",
  /** Warning. */
  warning: "#ffd700",
  /** Error / danger. */
  error: "#e06060",
  /** Border color for inputs and panels. */
  border: "#2a2a4e",
  /** Focused input border. */
  borderFocus: "#4a4a8e",
  /** Canvas focus outline. */
  canvasFocusOutline: "#00ff8844",
} as const;

export type UiColor = typeof ui;

// ─── Hub vs Spoke Palettes ───────────────────────────────────────────────────

/** Atmospheric color tinting for hub (social) spaces. */
export const hubPalette = {
  /** Warm ambient tint for hub spaces. */
  ambientTint: "#2a2040",
  /** Hub floor highlight — slightly warmer. */
  floorAccent: "#33284a",
  /** Light source warmth in hub. */
  lightWarmth: "#ffeedd",
  /** Sky / ceiling color for hub atmosphere. */
  skyTint: "#1a1530",
} as const;

export type HubPalette = typeof hubPalette;

/** Atmospheric color tinting for spoke (gameplay) spaces. */
export const spokePalette = {
  /** Cool ambient tint for spoke/dungeon spaces. */
  ambientTint: "#0d1a2a",
  /** Spoke floor — cooler, more dangerous. */
  floorAccent: "#1a2a3a",
  /** Light source in spoke — colder. */
  lightCoolness: "#aaccff",
  /** Sky / ceiling color for spoke atmosphere. */
  skyTint: "#080e1a",
} as const;

export type SpokePalette = typeof spokePalette;

// ─── FOV Falloff Desaturation ────────────────────────────────────────────────

/**
 * Desaturation levels for field-of-view falloff.
 * Values represent the fraction of original saturation retained (1.0 = full color).
 */
export const fovDesaturation = {
  /** Fully visible — no desaturation. */
  visible: 1.0,
  /** Partially visible (edge of FOV). */
  dim: 0.5,
  /** Previously seen but not currently visible. */
  remembered: 0.2,
  /** Never seen / fully hidden (rendered as background). */
  hidden: 0.0,
} as const;

export type FovDesaturation = typeof fovDesaturation;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All color tokens collected. */
export const colorTokens = {
  background,
  tileBackground,
  tileSymbol,
  entity,
  ui,
  hubPalette,
  spokePalette,
  fovDesaturation,
} as const;

export type ColorTokens = typeof colorTokens;
