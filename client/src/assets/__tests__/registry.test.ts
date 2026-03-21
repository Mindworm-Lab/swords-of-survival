/**
 * Tests for the semantic asset registry.
 *
 * Validates:
 *   1. All semantic families are defined
 *   2. All response families are defined
 *   3. Each response family has at least one audioCueId or visualTokenOverrides
 *   4. Audio cue IDs referenced in the registry exist in the audio module
 *   5. Registry is pure data (no side effects on import)
 *   6. Structural integrity of registry shapes
 */

import { describe, it, expect } from "vitest";
import {
  semanticFamilies,
  responseFamilies,
  SEMANTIC_FAMILY_KEYS,
  RESPONSE_FAMILY_KEYS,
  AUDIO_CUE_IDS,
  assetRegistry,
} from "../registry.ts";
import type {
  SemanticFamily,
  ResponseFamily,
  AudioCueId,
  SemanticFamilyKey,
  ResponseFamilyKey,
} from "../registry.ts";
import { isValidCueId, getRegisteredCueIds } from "../audio.ts";

// ─── 1. All Semantic Families Defined ───────────────────────────────────────

describe("Semantic families", () => {
  const expectedKeys: readonly SemanticFamilyKey[] = [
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
  ];

  it("defines all expected semantic family keys", () => {
    const actualKeys = Object.keys(semanticFamilies);
    for (const key of expectedKeys) {
      expect(actualKeys).toContain(key);
    }
  });

  it("SEMANTIC_FAMILY_KEYS matches the object keys", () => {
    const objectKeys = Object.keys(semanticFamilies).sort();
    const arrayKeys = [...SEMANTIC_FAMILY_KEYS].sort();
    expect(objectKeys).toEqual(arrayKeys);
  });

  it("each semantic family has required shape", () => {
    for (const key of SEMANTIC_FAMILY_KEYS) {
      const family: SemanticFamily = semanticFamilies[key];
      expect(typeof family.description).toBe("string");
      expect(family.description.length).toBeGreaterThan(0);
      expect(typeof family.visualTokenOverrides).toBe("object");
      expect(family.audioCueId === null || typeof family.audioCueId === "string").toBe(true);
    }
  });
});

// ─── 2. All Response Families Defined ───────────────────────────────────────

describe("Response families", () => {
  const expectedKeys: readonly ResponseFamilyKey[] = [
    "valid_move_preview",
    "blocked_move_feedback",
    "selection_emphasis",
    "range_boundary",
    "being_targeted",
    "action_confirmation",
    "failed_action",
  ];

  it("defines all expected response family keys", () => {
    const actualKeys = Object.keys(responseFamilies);
    for (const key of expectedKeys) {
      expect(actualKeys).toContain(key);
    }
  });

  it("RESPONSE_FAMILY_KEYS matches the object keys", () => {
    const objectKeys = Object.keys(responseFamilies).sort();
    const arrayKeys = [...RESPONSE_FAMILY_KEYS].sort();
    expect(objectKeys).toEqual(arrayKeys);
  });

  it("each response family has required shape", () => {
    for (const key of RESPONSE_FAMILY_KEYS) {
      const family: ResponseFamily = responseFamilies[key];
      expect(typeof family.description).toBe("string");
      expect(family.description.length).toBeGreaterThan(0);
      expect(typeof family.visualTokenOverrides).toBe("object");
      expect(family.audioCueId === null || typeof family.audioCueId === "string").toBe(true);
      expect(typeof family.priority).toBe("number");
      expect(family.priority).toBeGreaterThanOrEqual(0);
    }
  });
});

// ─── 3. Each Response Family Has At Least One Override or Audio Cue ─────────

describe("Response family completeness", () => {
  it("each response family has at least one audioCueId or visualTokenOverrides entry", () => {
    for (const key of RESPONSE_FAMILY_KEYS) {
      const family = responseFamilies[key];
      const hasOverrides = Object.keys(family.visualTokenOverrides).length > 0;
      const hasAudio = family.audioCueId !== null;
      expect(
        hasOverrides || hasAudio,
        `Response family "${key}" must have at least one audioCueId or visualTokenOverrides entry`,
      ).toBe(true);
    }
  });
});

// ─── 4. Audio Cue IDs in Registry Exist in Audio Module ─────────────────────

describe("Audio cue ID cross-reference", () => {
  it("all audio cue IDs in AUDIO_CUE_IDS are valid in the audio module", () => {
    for (const cueId of AUDIO_CUE_IDS) {
      expect(
        isValidCueId(cueId),
        `Audio cue ID "${cueId}" is in AUDIO_CUE_IDS but not registered in audio module`,
      ).toBe(true);
    }
  });

  it("audio module registered cue IDs match AUDIO_CUE_IDS", () => {
    const registeredIds = [...getRegisteredCueIds()].sort();
    const declaredIds = [...AUDIO_CUE_IDS].sort();
    expect(registeredIds).toEqual(declaredIds);
  });

  it("all audioCueIds referenced in semantic families exist in AUDIO_CUE_IDS", () => {
    const validIds = new Set<string>(AUDIO_CUE_IDS);
    for (const key of SEMANTIC_FAMILY_KEYS) {
      const cueId = semanticFamilies[key].audioCueId;
      if (cueId !== null) {
        expect(
          validIds.has(cueId),
          `Semantic family "${key}" references unknown audioCueId "${cueId}"`,
        ).toBe(true);
      }
    }
  });

  it("all audioCueIds referenced in response families exist in AUDIO_CUE_IDS", () => {
    const validIds = new Set<string>(AUDIO_CUE_IDS);
    for (const key of RESPONSE_FAMILY_KEYS) {
      const cueId = responseFamilies[key].audioCueId;
      if (cueId !== null) {
        expect(
          validIds.has(cueId),
          `Response family "${key}" references unknown audioCueId "${String(cueId)}"`,
        ).toBe(true);
      }
    }
  });
});

// ─── 5. Registry Is Pure Data ───────────────────────────────────────────────

describe("Registry purity", () => {
  it("assetRegistry is a plain object (no class instances, no functions)", () => {
    expect(typeof assetRegistry).toBe("object");
    expect(assetRegistry).not.toBeNull();
    expect(assetRegistry.constructor).toBe(Object);
  });

  it("semanticFamilies values contain no functions", () => {
    for (const key of SEMANTIC_FAMILY_KEYS) {
      const family = semanticFamilies[key];
      for (const value of Object.values(family)) {
        expect(typeof value).not.toBe("function");
      }
    }
  });

  it("responseFamilies values contain no functions", () => {
    for (const key of RESPONSE_FAMILY_KEYS) {
      const family = responseFamilies[key];
      for (const value of Object.values(family)) {
        expect(typeof value).not.toBe("function");
      }
    }
  });

  it("assetRegistry.audioCueIds is a readonly array of strings", () => {
    expect(Array.isArray(assetRegistry.audioCueIds)).toBe(true);
    for (const id of assetRegistry.audioCueIds) {
      expect(typeof id).toBe("string");
    }
  });
});

// ─── 6. Response Family Priority Ordering ───────────────────────────────────

describe("Response family priorities", () => {
  it("all priorities are distinct", () => {
    const priorities = RESPONSE_FAMILY_KEYS.map((key) => responseFamilies[key].priority);
    const unique = new Set(priorities);
    expect(unique.size).toBe(priorities.length);
  });

  it("blocked_move_feedback has higher priority than valid_move_preview", () => {
    expect(responseFamilies.blocked_move_feedback.priority).toBeGreaterThan(
      responseFamilies.valid_move_preview.priority,
    );
  });

  it("being_targeted has higher priority than selection_emphasis", () => {
    expect(responseFamilies.being_targeted.priority).toBeGreaterThan(
      responseFamilies.selection_emphasis.priority,
    );
  });
});

// ─── Utility: Ensure Types Align ────────────────────────────────────────────

describe("Type alignment", () => {
  it("AudioCueId type covers all AUDIO_CUE_IDS values", () => {
    // This is a compile-time check — if this compiles, the types align.
    const ids: readonly AudioCueId[] = AUDIO_CUE_IDS;
    expect(ids.length).toBeGreaterThan(0);
  });
});
