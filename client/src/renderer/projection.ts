/**
 * @module projection
 *
 * Pure math module for 3/4 axonometric tile projection.
 *
 * Converts between grid coordinates (col, row) and screen coordinates (x, y).
 * Uses a top-down view with vertical compression to create depth perception
 * — NOT a diamond/isometric rotation.
 *
 * Each tile occupies a rectangle of `tileWidth × tileHeight` pixels on screen,
 * where `tileHeight = tileWidth * verticalCompression`. Rows stack downward
 * with the compressed height; columns stack rightward at full width.
 *
 * No PixiJS dependency — pure arithmetic. Can be tested without a render context.
 *
 * Token references:
 * - `tileCell.width` (32) and `tileCell.height` (24) from spacing tokens
 * - `axonometricSkew.verticalCompression` (0.75) from deformation tokens
 */

import { tileCell } from "./tokens/spacing.ts";
import { axonometricSkew } from "./tokens/deformation.ts";

// ─── Types ───────────────────────────────────────────────────────────────────

/** A point in screen-pixel space. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** A point in grid-cell space. */
export interface GridPoint {
  readonly col: number;
  readonly row: number;
}

// ─── Constants (derived from tokens) ─────────────────────────────────────────

/** Tile width in screen pixels. */
export const TILE_WIDTH: number = tileCell.width;

/** Tile height in screen pixels (already incorporates vertical compression). */
export const TILE_HEIGHT: number = tileCell.height;

/**
 * Vertical compression factor from deformation tokens.
 * tileCell.height should equal tileCell.width * verticalCompression.
 * We keep this explicit for screenToGrid inverse calculation.
 */
export const VERTICAL_COMPRESSION: number = axonometricSkew.verticalCompression;

// ─── Projection Functions ────────────────────────────────────────────────────

/**
 * Convert grid (col, row) to screen (x, y) in 3/4 axonometric projection.
 *
 * The screen origin (0, 0) corresponds to the top-left corner of tile (0, 0).
 * The returned point is the **top-left corner** of the tile rectangle at that
 * grid position. To get the tile center, add (TILE_WIDTH / 2, TILE_HEIGHT / 2).
 *
 * @param col - Column index (x-axis in grid space)
 * @param row - Row index (y-axis in grid space)
 * @returns Screen position of the tile's top-left corner
 */
export function gridToScreen(col: number, row: number): ScreenPoint {
  return {
    x: col * TILE_WIDTH,
    y: row * TILE_HEIGHT,
  };
}

/**
 * Convert grid (col, row) to the screen-space **center** of that tile.
 *
 * Convenience for placing glyphs / sprites at the visual center.
 *
 * @param col - Column index
 * @param row - Row index
 * @returns Screen position of the tile's center
 */
export function gridToScreenCenter(col: number, row: number): ScreenPoint {
  return {
    x: col * TILE_WIDTH + TILE_WIDTH / 2,
    y: row * TILE_HEIGHT + TILE_HEIGHT / 2,
  };
}

/**
 * Convert screen (x, y) back to grid (col, row).
 *
 * Returns fractional values — callers should floor/round as needed
 * for tile hit-testing (typically `Math.floor` for both col and row).
 *
 * @param screenX - Horizontal screen coordinate in pixels
 * @param screenY - Vertical screen coordinate in pixels
 * @returns Fractional grid position
 */
export function screenToGrid(screenX: number, screenY: number): GridPoint {
  return {
    col: screenX / TILE_WIDTH,
    row: screenY / TILE_HEIGHT,
  };
}

/**
 * Convert screen coordinates to the integer grid cell containing that point.
 * Returns the floored grid position — the tile under the cursor.
 *
 * @param screenX - Horizontal screen coordinate in pixels
 * @param screenY - Vertical screen coordinate in pixels
 * @returns Integer grid cell coordinates
 */
export function screenToGridCell(screenX: number, screenY: number): GridPoint {
  return {
    col: Math.floor(screenX / TILE_WIDTH),
    row: Math.floor(screenY / TILE_HEIGHT),
  };
}

// ─── Tile Plate Geometry ─────────────────────────────────────────────────────

/**
 * Vertex offsets for a tile's "top face" polygon in the 3/4 axonometric view.
 *
 * The plate is a slightly compressed rectangle that gives the perception of
 * a tile sitting on a surface when viewed from a forward-tilted camera.
 * The top edge is slightly narrower than the bottom edge, creating a
 * subtle trapezoidal shape for depth.
 *
 * Coordinates are relative to the tile's top-left corner (0, 0).
 * Returns a flat array of [x1,y1, x2,y2, x3,y3, x4,y4] for PixiJS Graphics.poly().
 *
 * @param tileW - Tile width (defaults to TILE_WIDTH)
 * @param tileH - Tile height (defaults to TILE_HEIGHT)
 * @returns Flat array of 8 numbers — 4 vertices of the tile plate polygon
 */
export function tilePlateVertices(
  tileW: number = TILE_WIDTH,
  tileH: number = TILE_HEIGHT,
): readonly [number, number, number, number, number, number, number, number] {
  // Inset: how much narrower the top edge is vs the bottom edge.
  // A small value (2px) gives subtle perspective depth.
  const inset = tileW * 0.0625; // ~2px at 32px width

  // Top-left, top-right, bottom-right, bottom-left (clockwise)
  return [
    inset, 0,                 // top-left (inset inward)
    tileW - inset, 0,         // top-right (inset inward)
    tileW, tileH,             // bottom-right (full width)
    0, tileH,                 // bottom-left (full width)
  ] as const;
}

/**
 * Calculate the total screen dimensions for a room rendered in axonometric projection.
 *
 * @param roomCols - Number of tile columns in the room
 * @param roomRows - Number of tile rows in the room
 * @returns Width and height of the full room in screen pixels
 */
export function roomScreenSize(
  roomCols: number,
  roomRows: number,
): { width: number; height: number } {
  return {
    width: roomCols * TILE_WIDTH,
    height: roomRows * TILE_HEIGHT,
  };
}
