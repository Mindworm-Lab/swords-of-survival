/**
 * @module Camera
 *
 * Viewport camera for the 3/4 axonometric game board.
 *
 * Tracks a target position (typically the current player's screen-space
 * coordinates) and smoothly interpolates the viewport to keep the target
 * centered. Provides a stage offset that SceneRuntime applies to the
 * board container so the visible region follows the player.
 *
 * Smoothing uses exponential decay lerp:
 *   current += (target - current) * (1 - e^(-speed * dt))
 *
 * This approach is frame-rate independent and self-corrects — it always
 * converges toward the target regardless of irregular frame intervals.
 *
 * Token references:
 * - `spring.snappy.stiffness` from motion tokens drives the lerp speed
 */

import { spring } from "./tokens/motion.ts";

// ─── Constants ───────────────────────────────────────────────────────────────

/**
 * Lerp speed derived from spring.snappy.stiffness.
 * Higher stiffness → faster camera catch-up.
 * We scale down to a reasonable range for exponential decay (0–20ish).
 */
const CAMERA_LERP_SPEED: number = spring.snappy.stiffness / 50; // 400/50 = 8

/**
 * Snap threshold in pixels. When the camera is within this distance
 * of its target, it snaps exactly to avoid sub-pixel jitter.
 */
const SNAP_THRESHOLD = 0.5;

// ─── Camera Class ────────────────────────────────────────────────────────────

/**
 * Viewport camera that smoothly follows a target position.
 *
 * Usage:
 * ```ts
 * const camera = new Camera();
 * camera.setViewport(800, 600);
 * camera.setTarget(playerScreenX, playerScreenY);
 * camera.snapToTarget(); // initial placement (no smoothing)
 *
 * // On each frame or state update:
 * camera.update(deltaMs);
 * const offset = camera.getOffset();
 * boardContainer.x = offset.x;
 * boardContainer.y = offset.y;
 * ```
 */
export class Camera {
  /** Target position in screen coords (where the player is). */
  private targetX = 0;
  private targetY = 0;

  /** Current position (smoothly approaches target). */
  private currentX = 0;
  private currentY = 0;

  /** Viewport dimensions in pixels. */
  private viewportWidth = 0;
  private viewportHeight = 0;

  /** Whether the camera has ever received a target (for initial snap). */
  private hasTarget = false;

  // ── Public API ──────────────────────────────────────────────────────────

  /**
   * Set the target position the camera should follow.
   * Typically the player's projected screen-space center.
   *
   * On the first call, automatically snaps (no smoothing) so the
   * board doesn't visibly slide from (0,0) to the player position.
   *
   * @param x - Target x in screen coordinates
   * @param y - Target y in screen coordinates
   */
  setTarget(x: number, y: number): void {
    this.targetX = x;
    this.targetY = y;

    if (!this.hasTarget) {
      this.hasTarget = true;
      this.snapToTarget();
    }
  }

  /**
   * Update camera position toward the target using frame-rate-independent
   * exponential decay lerp.
   *
   * Call once per frame or per state update.
   *
   * @param deltaMs - Elapsed time since last update in milliseconds.
   *                  Pass 0 or negative to skip (no movement).
   */
  update(deltaMs: number): void {
    if (deltaMs <= 0) return;

    const dt = deltaMs / 1000; // convert to seconds
    const factor = 1 - Math.exp(-CAMERA_LERP_SPEED * dt);

    const dx = this.targetX - this.currentX;
    const dy = this.targetY - this.currentY;

    // Apply exponential lerp
    this.currentX += dx * factor;
    this.currentY += dy * factor;

    // Snap to target when close enough to avoid sub-pixel jitter
    if (Math.abs(dx) < SNAP_THRESHOLD && Math.abs(dy) < SNAP_THRESHOLD) {
      this.currentX = this.targetX;
      this.currentY = this.targetY;
    }
  }

  /**
   * Immediately jump to the target position without smoothing.
   * Use for initial placement, room transitions, or teleportation.
   */
  snapToTarget(): void {
    this.currentX = this.targetX;
    this.currentY = this.targetY;
  }

  /**
   * Set the viewport dimensions (the visible area in pixels).
   * Typically matches the PixiJS renderer or canvas size.
   *
   * @param width - Viewport width in pixels
   * @param height - Viewport height in pixels
   */
  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  /**
   * Get the offset to apply to the board container so the camera's
   * current position is centered in the viewport.
   *
   * Apply these values directly to the board container's position:
   * ```ts
   * boardContainer.x = offset.x;
   * boardContainer.y = offset.y;
   * ```
   *
   * @returns Stage offset (x, y) in pixels
   */
  getOffset(): { readonly x: number; readonly y: number } {
    return {
      x: this.viewportWidth / 2 - this.currentX,
      y: this.viewportHeight / 2 - this.currentY,
    };
  }

  // ── Accessors (for testing / debugging) ─────────────────────────────────

  /** Current camera position X (read-only). */
  get positionX(): number {
    return this.currentX;
  }

  /** Current camera position Y (read-only). */
  get positionY(): number {
    return this.currentY;
  }

  /** Target camera position X (read-only). */
  get targetPositionX(): number {
    return this.targetX;
  }

  /** Target camera position Y (read-only). */
  get targetPositionY(): number {
    return this.targetY;
  }

  /** Current viewport width (read-only). */
  get width(): number {
    return this.viewportWidth;
  }

  /** Current viewport height (read-only). */
  get height(): number {
    return this.viewportHeight;
  }
}
