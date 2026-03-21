/**
 * Glyph scale tokens for Swords of Survival.
 *
 * Glyph sizing relative to tile cells, entity glyph scaling,
 * and symbol weight categories. These control how large
 * symbols render within their containing tile cells.
 */

// ─── Glyph-to-Cell Ratios ───────────────────────────────────────────────────

/**
 * How much of the tile cell a glyph occupies (0–1 fraction).
 * A value of 0.85 means the glyph font-size is 85% of cell size.
 */
export const glyphCellRatio = {
  /** Tile symbols (walls, floors, doors). */
  tile: 0.9,
  /** Player character glyphs — slightly larger for emphasis. */
  player: 0.92,
  /** Entity / NPC glyphs. */
  entity: 0.85,
  /** Item pickup glyphs — smaller to feel subordinate. */
  item: 0.7,
  /** Effect / particle glyphs (damage numbers, sparkles). */
  effect: 0.5,
  /** Minimap glyphs — dense, small. */
  minimap: 0.6,
} as const;

export type GlyphCellRatio = typeof glyphCellRatio;

// ─── Entity Glyph Scaling ────────────────────────────────────────────────────

/**
 * Scale multipliers for entity glyphs based on significance.
 * Applied on top of the base glyphCellRatio.entity.
 * 1.0 = base size, >1 = enlarged (bosses), <1 = diminished.
 */
export const entityScale = {
  /** Standard creature. */
  normal: 1.0,
  /** Elite / veteran creature — slightly larger. */
  elite: 1.15,
  /** Boss creature — noticeably larger. */
  boss: 1.3,
  /** Swarm / minion — slightly smaller. */
  minion: 0.85,
} as const;

export type EntityScale = typeof entityScale;

// ─── Symbol Weight Categories ────────────────────────────────────────────────

/**
 * Font weight applied to glyph symbols based on their category.
 * Heavier weight = more visual presence = higher perceived importance.
 */
export const symbolWeight = {
  /** Background tiles — light, recessive. */
  terrain: 400,
  /** Interactive objects (doors, chests). */
  interactive: 500,
  /** NPCs and creatures. */
  creature: 600,
  /** Player characters — maximum presence. */
  player: 700,
  /** UI overlay symbols (cursors, indicators). */
  indicator: 700,
} as const;

export type SymbolWeight = typeof symbolWeight;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All glyph scale tokens collected. */
export const glyphScaleTokens = {
  glyphCellRatio,
  entityScale,
  symbolWeight,
} as const;

export type GlyphScaleTokens = typeof glyphScaleTokens;
