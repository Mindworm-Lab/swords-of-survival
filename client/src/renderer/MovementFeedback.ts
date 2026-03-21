/**
 * @module MovementFeedback
 *
 * Manages movement visual state within the SceneRuntime.
 *
 * Provides immediate visual feedback for player movement:
 * - **Anticipation**: On move input, shifts the player glyph ~30% toward
 *   the target tile, giving instant responsiveness before server confirms.
 * - **Confirmation**: On move_result accepted, completes the visual
 *   transition with a brief green pulse.
 * - **Rejection**: On move_result rejected, snaps the player back with
 *   a shake animation and red flash.
 * - **Movement preview**: Highlights adjacent walkable tiles around the
 *   player so they know where they can move.
 * - **Auto-timeout**: If no server response arrives within 2s, reverts
 *   to idle — anticipation never creates durable false state.
 *
 * All timing values come from motion tokens; all colors from color/focus tokens.
 * Walkability is a presentation heuristic (floor/door = walkable) — the server
 * remains authoritative for actual movement validation.
 */

import type { Direction, Position } from "@swords-of-survival/protocol";

import { duration } from "./tokens/motion.ts";
import { entity as entityColors, ui } from "./tokens/color.ts";
import { selection } from "./tokens/focus.ts";
import { TILE_WIDTH, TILE_HEIGHT } from "./projection.ts";

// ─── Types ───────────────────────────────────────────────────────────────────

/** Movement feedback animation state. */
export type MoveState = "idle" | "anticipating" | "confirmed" | "rejected";

/** Minimal tile info needed for walkability check — only tileType is required. */
export interface TileInfo {
  readonly tileType: string;
}

/** Visual offset in screen-space pixels applied to the player glyph. */
export interface VisualOffset {
  readonly dx: number;
  readonly dy: number;
}

/** Visual tint to apply to the player glyph (hex color + alpha 0–1). */
export interface GlyphTint {
  readonly color: string;
  readonly alpha: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** Walkable tile types — presentation heuristic matching server content loading. */
const WALKABLE_TILE_TYPES: ReadonlySet<string> = new Set(["floor", "door"]);

/** Fraction of a tile to shift during anticipation (30%). */
const ANTICIPATION_FRACTION = 0.3;

/** Shake amplitude in pixels for rejected moves. */
const SHAKE_AMPLITUDE = 2;

/** Number of shake oscillations during rejection. */
const SHAKE_OSCILLATIONS = 3;

/** Auto-timeout in ms — revert to idle if no server response. */
const AUTO_TIMEOUT_MS = 2000;

/** Direction vectors mapping direction to grid deltas. */
const DIRECTION_DELTA: Readonly<Record<Direction, { dx: number; dy: number }>> = {
  up:    { dx:  0, dy: -1 },
  down:  { dx:  0, dy:  1 },
  left:  { dx: -1, dy:  0 },
  right: { dx:  1, dy:  0 },
} as const;

// ─── Easing Helpers ──────────────────────────────────────────────────────────

/** Ease-out cubic: fast start, smooth deceleration. */
function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/** Ease-in-out for smooth shake oscillation. */
function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

// ─── MovementFeedback Class ──────────────────────────────────────────────────

export class MovementFeedback {
  // ── Current state ──
  private state: MoveState = "idle";

  // ── Animation tracking ──
  private elapsed = 0;
  private animDuration = 0;

  // ── Computed offsets ──
  private currentOffset: VisualOffset = { dx: 0, dy: 0 };
  private targetOffset: VisualOffset = { dx: 0, dy: 0 };

  // ── Anticipation offset (what we started from, for rejection snap-back) ──
  private anticipationOffset: VisualOffset = { dx: 0, dy: 0 };

  // ── Glyph tint (for confirmation/rejection flash) ──
  private currentTint: GlyphTint = { color: entityColors.currentPlayer, alpha: 0 };

  // ── Auto-timeout ──
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Preview state ──
  private adjacentWalkableCache: readonly Position[] = [];

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Call when the player sends a move command — starts anticipation visual.
   * Shifts the player glyph ~30% of a tile toward the target direction.
   */
  anticipateMove(direction: Direction, _fromPos: Position): void {
    this.clearTimeout();
    this.state = "anticipating";
    this.elapsed = 0;
    this.animDuration = duration.responsive; // 120ms

    const delta = DIRECTION_DELTA[direction];
    this.targetOffset = {
      dx: delta.dx * TILE_WIDTH * ANTICIPATION_FRACTION,
      dy: delta.dy * TILE_HEIGHT * ANTICIPATION_FRACTION,
    };
    this.currentOffset = { dx: 0, dy: 0 };
    this.currentTint = { color: entityColors.currentPlayer, alpha: 0 };

    // Auto-timeout: revert to idle if server doesn't respond
    this.timeoutTimer = setTimeout(() => {
      if (this.state === "anticipating") {
        this.resetToIdle();
      }
    }, AUTO_TIMEOUT_MS);
  }

  /**
   * Call when move_result arrives from the server.
   *
   * @param accepted - Whether the server accepted the move.
   * @param _confirmedPos - Server-confirmed player position (used for camera, not offset).
   * @param direction - Direction of the move attempt.
   * @param _reason - Optional rejection reason (for future UI display).
   */
  resolveMoveResult(
    accepted: boolean,
    _confirmedPos: Position,
    _direction: Direction,
    _reason?: string,
  ): void {
    this.clearTimeout();

    if (accepted) {
      // ── Confirmed: brief green pulse, then idle ──
      this.state = "confirmed";
      this.elapsed = 0;
      this.animDuration = duration.responsive; // 120ms

      // Store current anticipation offset so we can animate it to zero
      this.anticipationOffset = { ...this.currentOffset };
      this.targetOffset = { dx: 0, dy: 0 };
      this.currentTint = { color: ui.success, alpha: 0.6 };
    } else {
      // ── Rejected: shake + red flash, then idle ──
      this.state = "rejected";
      this.elapsed = 0;
      this.animDuration = duration.quick; // 200ms

      // Store anticipation offset for snap-back
      this.anticipationOffset = { ...this.currentOffset };
      this.targetOffset = { dx: 0, dy: 0 };
      this.currentTint = { color: ui.error, alpha: 0.7 };
    }
  }

  /**
   * Called each render frame to update animations.
   * @param deltaMs - Time elapsed since last frame in milliseconds.
   */
  update(deltaMs: number): void {
    if (this.state === "idle") return;

    this.elapsed += deltaMs;
    const progress = Math.min(this.elapsed / this.animDuration, 1);

    switch (this.state) {
      case "anticipating":
        this.updateAnticipation(progress);
        break;
      case "confirmed":
        this.updateConfirmed(progress);
        break;
      case "rejected":
        this.updateRejected(progress);
        break;
    }

    // Auto-transition to idle when animation completes
    if (progress >= 1 && (this.state === "confirmed" || this.state === "rejected")) {
      this.resetToIdle();
    }
  }

  /**
   * Get the visual offset for the player glyph (anticipation/rejection shift).
   * Applied additively to the player's screen-space position.
   */
  getPlayerVisualOffset(): VisualOffset {
    return this.currentOffset;
  }

  /**
   * Get the current glyph tint for confirmation/rejection flash.
   * Alpha > 0 means the tint is active.
   */
  getGlyphTint(): GlyphTint {
    return this.currentTint;
  }

  /** Get the current movement feedback state. */
  getState(): MoveState {
    return this.state;
  }

  /**
   * Get positions of adjacent walkable tiles for movement preview highlights.
   *
   * Walkability is derived from tileType:
   * - floor, door → walkable
   * - wall, water, lava → not walkable
   *
   * @param playerPos - Current player grid position.
   * @param tiles - 2D tile array from game state (tiles[y][x]).
   * @returns Array of walkable adjacent positions.
   */
  getAdjacentWalkable(
    playerPos: Position,
    tiles: ReadonlyArray<ReadonlyArray<TileInfo>>,
  ): readonly Position[] {
    const result: Position[] = [];
    const directions: readonly Direction[] = ["up", "down", "left", "right"];

    for (const dir of directions) {
      const delta = DIRECTION_DELTA[dir];
      const nx = playerPos.x + delta.dx;
      const ny = playerPos.y + delta.dy;

      // Bounds check
      if (ny < 0 || ny >= tiles.length) continue;
      const row = tiles[ny];
      if (row === undefined) continue;
      if (nx < 0 || nx >= row.length) continue;
      const tile = row[nx];
      if (tile === undefined) continue;

      if (WALKABLE_TILE_TYPES.has(tile.tileType)) {
        result.push({ x: nx, y: ny });
      }
    }

    this.adjacentWalkableCache = result;
    return result;
  }

  /**
   * Get the cached adjacent walkable positions from the last getAdjacentWalkable call.
   * Useful for rendering without recomputing every frame.
   */
  getCachedAdjacentWalkable(): readonly Position[] {
    return this.adjacentWalkableCache;
  }

  /** Get the highlight color for movement preview tiles. */
  getPreviewHighlightColor(): string {
    return selection.outlineColor;
  }

  /** Get the highlight opacity for movement preview tiles. */
  getPreviewHighlightAlpha(): number {
    return selection.backgroundTintOpacity;
  }

  /** Clean up timers and reset state. */
  destroy(): void {
    this.clearTimeout();
    this.resetToIdle();
  }

  // ─── Animation Updaters ───────────────────────────────────────────────────

  /** Ease toward the anticipation offset. */
  private updateAnticipation(progress: number): void {
    const eased = easeOutCubic(progress);
    this.currentOffset = {
      dx: this.targetOffset.dx * eased,
      dy: this.targetOffset.dy * eased,
    };
  }

  /**
   * Confirmed: ease the offset back to zero (game state has updated the
   * player's position, so the visual offset should converge to zero).
   * Also fade the green tint.
   */
  private updateConfirmed(progress: number): void {
    const eased = easeOutCubic(progress);

    // Lerp offset from anticipation position back to zero
    this.currentOffset = {
      dx: this.anticipationOffset.dx * (1 - eased),
      dy: this.anticipationOffset.dy * (1 - eased),
    };

    // Fade out the green tint
    this.currentTint = {
      color: ui.success,
      alpha: 0.6 * (1 - eased),
    };
  }

  /**
   * Rejected: snap back to original position with a shake animation.
   * Also flash red, fading out.
   */
  private updateRejected(progress: number): void {
    const eased = easeOutCubic(progress);

    // Snap back: lerp from anticipation to zero
    const snapProgress = Math.min(progress * 2, 1); // Fast snap back in first half
    const snapEased = easeOutCubic(snapProgress);
    const baseX = this.anticipationOffset.dx * (1 - snapEased);
    const baseY = this.anticipationOffset.dy * (1 - snapEased);

    // Shake overlay: sinusoidal oscillation that decays
    const shakeDecay = 1 - eased;
    const shakePhase = easeInOutSine((progress * SHAKE_OSCILLATIONS) % 1);
    const shakeX = SHAKE_AMPLITUDE * (shakePhase * 2 - 1) * shakeDecay;

    this.currentOffset = {
      dx: baseX + shakeX,
      dy: baseY,
    };

    // Fade out the red tint
    this.currentTint = {
      color: ui.error,
      alpha: 0.7 * (1 - eased),
    };
  }

  // ─── Internal Helpers ─────────────────────────────────────────────────────

  /** Reset all state to idle with zero offset. */
  private resetToIdle(): void {
    this.state = "idle";
    this.elapsed = 0;
    this.currentOffset = { dx: 0, dy: 0 };
    this.targetOffset = { dx: 0, dy: 0 };
    this.anticipationOffset = { dx: 0, dy: 0 };
    this.currentTint = { color: entityColors.currentPlayer, alpha: 0 };
  }

  /** Clear any pending auto-timeout. */
  private clearTimeout(): void {
    if (this.timeoutTimer !== null) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }
}
