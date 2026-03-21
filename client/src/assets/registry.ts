/**
 * Semantic Asset Registry for Swords of Survival.
 *
 * Maps gameplay meanings to concrete visual token overrides and audio cue IDs.
 * Two classification axes:
 *   1. Semantic families — what the game state means
 *   2. Response families — how the game responds visually/aurally
 *
 * This module is pure data — no side effects, no DOM, no rendering imports.
 * Could be loaded from JSON in a future iteration.
 *
 * @module assets/registry
 */

// ─── Audio Cue IDs ──────────────────────────────────────────────────────────

/**
 * All known audio cue identifiers.
 * Each maps to a Howl instance in the audio module.
 */
export const AUDIO_CUE_IDS = [
  "move_confirm",
  "move_blocked",
  "action_confirm",
  "action_failed",
  "damage_hit",
  "damage_taken",
  "item_pickup",
  "door_open",
  "ambient_hub",
  "ambient_spoke",
  "player_join",
  "player_leave",
  "system_notification",
] as const;

export type AudioCueId = (typeof AUDIO_CUE_IDS)[number];

// ─── Visual Token Override References ───────────────────────────────────────

/**
 * A reference to a visual token value from the renderer/tokens system.
 * Uses dot-path notation: "category.subcategory.property".
 *
 * Not validated at compile time against actual token paths —
 * the renderer resolves these at runtime.
 */
export type TokenPath = string;

/**
 * Visual token overrides applied when a semantic state is active.
 * Keys are token paths, values are the override values.
 */
export interface VisualTokenOverrides {
  /** Token paths to override with specific values. */
  readonly [tokenPath: TokenPath]: string | number | boolean | readonly number[];
}

// ─── Semantic Family Definition ─────────────────────────────────────────────

/**
 * A semantic family describes what a game state condition means.
 * It carries default visual and audio associations.
 */
export interface SemanticFamily {
  /** Human-readable description of this semantic category. */
  readonly description: string;
  /** Default visual token overrides when this state is active. */
  readonly visualTokenOverrides: VisualTokenOverrides;
  /** Optional default audio cue to play when state is entered. */
  readonly audioCueId: AudioCueId | null;
}

// ─── Response Family Definition ─────────────────────────────────────────────

/**
 * A response family describes how the game responds to player action.
 * It maps to concrete visual overrides, audio cues, and a priority
 * for layering when multiple responses overlap.
 */
export interface ResponseFamily {
  /** Human-readable description of this response. */
  readonly description: string;
  /** Visual token overrides applied during this response. */
  readonly visualTokenOverrides: VisualTokenOverrides;
  /** Audio cue to play when this response triggers. */
  readonly audioCueId: AudioCueId | null;
  /**
   * Priority for layering when multiple responses overlap.
   * Higher number = rendered on top / plays audio over lower priority.
   */
  readonly priority: number;
}

// ─── Semantic Families Registry ─────────────────────────────────────────────

export const SEMANTIC_FAMILY_KEYS = [
  "world_state",
  "player_state",
  "allied_actor_state",
  "hostile_actor_state",
  "movement_legality",
  "movement_execution",
  "interaction_affordance",
  "invalid_action_feedback",
  "damage_feedback",
  "environmental_ambience",
  "social_ambience",
  "system_feedback",
] as const;

export type SemanticFamilyKey = (typeof SEMANTIC_FAMILY_KEYS)[number];

/**
 * Semantic families — what the game state means.
 *
 * Each family maps a gameplay concept to default visual and audio treatment.
 * Token path references use the convention: "tokenModule.subGroup.property"
 * matching the renderer/tokens barrel export structure.
 */
export const semanticFamilies = {
  world_state: {
    description: "Terrain, environment features, and tile-level world state",
    visualTokenOverrides: {
      "color.tileBackground": "context-dependent",
      "color.tileSymbol": "context-dependent",
      "atmosphere.fog.maxOpacity": 0.85,
    },
    audioCueId: null,
  },

  player_state: {
    description: "The player's own avatar — position, health, status",
    visualTokenOverrides: {
      "color.entity.currentPlayer": "#00ff88",
      "focus.selection.outlineColor": "#00ff88",
      "glyphScale.entityScale.player": 1.2,
    },
    audioCueId: null,
  },

  allied_actor_state: {
    description: "Friendly NPCs and party members",
    visualTokenOverrides: {
      "color.entity.friendly": "#60c0e0",
      "glyphScale.entityScale.npc": 1.0,
    },
    audioCueId: null,
  },

  hostile_actor_state: {
    description: "Enemies, threats, and hostile entities",
    visualTokenOverrides: {
      "color.entity.hostile": "#e06060",
      "focus.threatened.tintColor": "#ff000033",
      "focus.threatened.pulseHz": 2.0,
    },
    audioCueId: null,
  },

  movement_legality: {
    description: "Whether adjacent tiles are legal movement destinations",
    visualTokenOverrides: {
      "focus.hover.glowColor": "#ffffff44",
      "focus.hover.brightnessBoost": 0.15,
    },
    audioCueId: null,
  },

  movement_execution: {
    description: "Active movement in progress — the player is transitioning between tiles",
    visualTokenOverrides: {
      "motion.spring.snappy.stiffness": 400,
      "motion.spring.snappy.damping": 30,
      "motion.duration.quick": 200,
    },
    audioCueId: "move_confirm",
  },

  interaction_affordance: {
    description: "Interactable objects — doors, items, chests, NPCs with dialogue",
    visualTokenOverrides: {
      "color.tileSymbol.door": "#daa520",
      "color.entity.item": "#c0a040",
      "focus.hover.scale": 1.12,
    },
    audioCueId: null,
  },

  invalid_action_feedback: {
    description: "Blocked move, failed action, disallowed interaction",
    visualTokenOverrides: {
      "color.ui.error": "#e06060",
      "motion.duration.instant": 50,
    },
    audioCueId: "move_blocked",
  },

  damage_feedback: {
    description: "Taking or dealing damage — hit confirmation, injury",
    visualTokenOverrides: {
      "color.ui.error": "#e06060",
      "focus.threatened.tintColor": "#ff000055",
      "motion.duration.responsive": 120,
    },
    audioCueId: "damage_hit",
  },

  environmental_ambience: {
    description: "Background atmosphere — affects the entire scene mood",
    visualTokenOverrides: {
      "atmosphere.ambientTint.spoke.intensity": 0.2,
      "atmosphere.lightFlicker.enabledInSpoke": true,
      "atmosphere.fog.curveExponent": 1.5,
    },
    audioCueId: "ambient_spoke",
  },

  social_ambience: {
    description: "Hub-specific social atmosphere — warm, inviting, safe",
    visualTokenOverrides: {
      "atmosphere.ambientTint.hub.intensity": 0.15,
      "atmosphere.lightFlicker.enabledInHub": false,
      "color.hubPalette.lightWarmth": "#ffeedd",
    },
    audioCueId: "ambient_hub",
  },

  system_feedback: {
    description: "Diagnostic and system messages — connection status, errors, pings",
    visualTokenOverrides: {
      "color.ui.textSecondary": "#8888aa",
    },
    audioCueId: "system_notification",
  },
} as const satisfies Record<SemanticFamilyKey, SemanticFamily>;

export type SemanticFamilies = typeof semanticFamilies;

// ─── Response Families Registry ─────────────────────────────────────────────

export const RESPONSE_FAMILY_KEYS = [
  "valid_move_preview",
  "blocked_move_feedback",
  "selection_emphasis",
  "range_boundary",
  "being_targeted",
  "action_confirmation",
  "failed_action",
] as const;

export type ResponseFamilyKey = (typeof RESPONSE_FAMILY_KEYS)[number];

/**
 * Response families — how the game responds visually and aurally.
 *
 * Each response maps to visual overrides, an audio cue, and a priority.
 * When multiple responses overlap on the same tile/entity, higher
 * priority wins for rendering; audio cues may layer.
 */
export const responseFamilies = {
  valid_move_preview: {
    description: "Highlight legal move destinations — adjacent walkable tiles",
    visualTokenOverrides: {
      "focus.hover.glowColor": "#00ff8866",
      "focus.hover.brightnessBoost": 0.2,
      "focus.selection.backgroundTintOpacity": 0.1,
    },
    audioCueId: null,
    priority: 10,
  },

  blocked_move_feedback: {
    description: "Flash/shake on invalid move attempt — brief, sharp feedback",
    visualTokenOverrides: {
      "color.ui.error": "#e06060",
      "focus.threatened.tintColor": "#ff000044",
      "motion.duration.instant": 50,
    },
    audioCueId: "move_blocked",
    priority: 80,
  },

  selection_emphasis: {
    description: "Selected tile or entity highlight — persistent, calm emphasis",
    visualTokenOverrides: {
      "focus.selection.outlineColor": "#00ff88",
      "focus.selection.outlineWidth": 2,
      "focus.selection.pulseAmplitude": 0.3,
      "focus.selection.pulseFrequencyHz": 1.5,
    },
    audioCueId: null,
    priority: 20,
  },

  range_boundary: {
    description: "Edge of movement or action range — subtle perimeter marker",
    visualTokenOverrides: {
      "focus.selection.outlineColor": "#4a8ad4",
      "focus.selection.outlineStyle": "dashed",
      "focus.selection.outlineWidth": 1,
      "focus.selection.backgroundTintOpacity": 0.05,
    },
    audioCueId: null,
    priority: 5,
  },

  being_targeted: {
    description: "Threatened by hostile — danger indicator on affected tiles",
    visualTokenOverrides: {
      "focus.threatened.tintColor": "#ff000033",
      "focus.threatened.edgeColor": "#ff4444",
      "focus.threatened.edgeWidth": 1,
      "focus.threatened.pulseHz": 2.0,
      "focus.threatened.pulseOpacityRange": [0.1, 0.35],
    },
    audioCueId: "damage_taken",
    priority: 70,
  },

  action_confirmation: {
    description: "Successful action — visual and audio confirmation",
    visualTokenOverrides: {
      "color.ui.success": "#00ff88",
      "focus.hover.brightnessBoost": 0.25,
      "motion.duration.responsive": 120,
    },
    audioCueId: "action_confirm",
    priority: 50,
  },

  failed_action: {
    description: "Failed action — distinct from blocked move, general failure",
    visualTokenOverrides: {
      "color.ui.warning": "#ffd700",
      "motion.duration.instant": 50,
    },
    audioCueId: "action_failed",
    priority: 60,
  },
} as const satisfies Record<ResponseFamilyKey, ResponseFamily>;

export type ResponseFamilies = typeof responseFamilies;

// ─── Full Registry ──────────────────────────────────────────────────────────

/**
 * The complete semantic asset registry.
 * Pure data — no side effects on import.
 */
export const assetRegistry = {
  semanticFamilies,
  responseFamilies,
  audioCueIds: AUDIO_CUE_IDS,
} as const;

export type AssetRegistry = typeof assetRegistry;
