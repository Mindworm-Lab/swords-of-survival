/**
 * Keyboard input handler for game movement.
 *
 * Maps arrow keys and WASD to Direction type, throttles to prevent
 * key-repeat spam. Operates on raw DOM events — decoupled from React.
 */

import type { Direction } from "@swords-of-survival/protocol";

// ─── Key Mapping ─────────────────────────────────────────────────────────────

/** Maps keyboard keys to movement directions. */
const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  W: "up",
  s: "down",
  S: "down",
  a: "left",
  A: "left",
  d: "right",
  D: "right",
};

// ─── Input Handler ───────────────────────────────────────────────────────────

export type MoveCallback = (direction: Direction) => void;

export interface InputHandler {
  /** Start listening for keyboard input on the given element. */
  attach(element: HTMLElement): void;
  /** Stop listening for keyboard input. */
  detach(): void;
}

/**
 * Creates a keyboard input handler that calls `onMove` when a movement
 * key is pressed. Throttled to maxMovesPerSecond (default: 10).
 */
export function createInputHandler(
  onMove: MoveCallback,
  maxMovesPerSecond: number = 10,
): InputHandler {
  const minInterval = 1000 / maxMovesPerSecond;
  let lastMoveTime = 0;
  let currentElement: HTMLElement | null = null;

  function handleKeyDown(event: KeyboardEvent): void {
    const direction = KEY_TO_DIRECTION[event.key];
    if (direction === undefined) return;

    // Prevent default scrolling behavior for arrow keys
    event.preventDefault();

    const now = performance.now();
    if (now - lastMoveTime < minInterval) return;

    lastMoveTime = now;
    onMove(direction);
  }

  return {
    attach(element: HTMLElement) {
      if (currentElement !== null) {
        currentElement.removeEventListener("keydown", handleKeyDown);
      }
      currentElement = element;
      currentElement.addEventListener("keydown", handleKeyDown);
    },

    detach() {
      if (currentElement !== null) {
        currentElement.removeEventListener("keydown", handleKeyDown);
        currentElement = null;
      }
    },
  };
}
