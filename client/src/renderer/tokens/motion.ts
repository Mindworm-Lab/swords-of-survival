/**
 * Motion tokens for Swords of Survival.
 *
 * Animation durations, easing curves, and transition speeds.
 * Durations are in milliseconds. Easing curves provided as both
 * CSS cubic-bezier strings and numeric control-point arrays.
 *
 * Motion tokens are the single source of truth for ALL animation timing.
 * prefers-reduced-motion should zero all durations at the consumer level.
 */

// ─── Durations (ms) ─────────────────────────────────────────────────────────

/**
 * Animation durations in milliseconds.
 * Named by perceptual intent, not by value.
 */
export const duration = {
  /** Instant feedback — button press, highlight toggle. */
  instant: 50,
  /** Responsive — input acknowledgment, hover effects. */
  responsive: 120,
  /** Quick — tile movement, small state changes. */
  quick: 200,
  /** Standard — most transitions, panel slides. */
  standard: 300,
  /** Moderate — attack animations, modal open/close. */
  moderate: 450,
  /** Slow — dramatic reveals, space transitions. */
  slow: 600,
  /** Cinematic — splash screens, major scene changes. */
  cinematic: 900,
} as const;

export type Duration = typeof duration;

// ─── Easing Curves ───────────────────────────────────────────────────────────

/**
 * CSS cubic-bezier easing strings for use in CSS transitions / animations.
 */
export const easingCss = {
  /** Snappy deceleration — movement arrival, slide-in. */
  easeOut: "cubic-bezier(0.16, 1, 0.3, 1)",
  /** Gentle acceleration — movement departure, slide-out. */
  easeIn: "cubic-bezier(0.55, 0, 1, 0.45)",
  /** Smooth both ends — standard transitions. */
  easeInOut: "cubic-bezier(0.45, 0, 0.55, 1)",
  /** Slight overshoot — bouncy arrival, playful feedback. */
  overshoot: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  /** Sharp snap — damage flash, error shake. */
  sharp: "cubic-bezier(0.4, 0, 0.2, 1)",
  /** Linear — progress bars, constant-speed motion. */
  linear: "cubic-bezier(0, 0, 1, 1)",
} as const;

export type EasingCss = typeof easingCss;

/**
 * Numeric control points [x1, y1, x2, y2] for programmatic easing.
 * Same curves as easingCss, for use in PixiJS / JS animation engines.
 */
export const easingPoints = {
  easeOut: [0.16, 1, 0.3, 1] as const,
  easeIn: [0.55, 0, 1, 0.45] as const,
  easeInOut: [0.45, 0, 0.55, 1] as const,
  overshoot: [0.34, 1.56, 0.64, 1] as const,
  sharp: [0.4, 0, 0.2, 1] as const,
  linear: [0, 0, 1, 1] as const,
} as const;

export type EasingPoints = typeof easingPoints;

// ─── Spring Parameters ───────────────────────────────────────────────────────

/**
 * Spring physics parameters for PixiJS / motion library animations.
 * Preferred over duration-based timing for interruptible, natural motion.
 */
export const spring = {
  /** Snappy — responsive UI feedback, quick settle. */
  snappy: { stiffness: 400, damping: 30, mass: 1 },
  /** Standard — general-purpose motion. */
  standard: { stiffness: 200, damping: 20, mass: 1 },
  /** Gentle — slow, deliberate transitions. */
  gentle: { stiffness: 120, damping: 18, mass: 1 },
  /** Bouncy — playful, overshooting motion. */
  bouncy: { stiffness: 300, damping: 12, mass: 1 },
  /** Heavy — weighty, dramatic movement. */
  heavy: { stiffness: 150, damping: 25, mass: 2 },
} as const;

export type Spring = typeof spring;

// ─── Aggregate Export ────────────────────────────────────────────────────────

/** All motion tokens collected. */
export const motionTokens = {
  duration,
  easingCss,
  easingPoints,
  spring,
} as const;

export type MotionTokens = typeof motionTokens;
