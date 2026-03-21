/**
 * Assets barrel export for Swords of Survival.
 *
 * Re-exports the semantic asset registry, audio manager, and all types.
 * Consumers import from here:
 *   import { assetRegistry, playSound, setAmbient } from '../assets';
 *
 * @module assets
 */

// ─── Registry ───────────────────────────────────────────────────────────────

export {
  assetRegistry,
  semanticFamilies,
  responseFamilies,
  SEMANTIC_FAMILY_KEYS,
  RESPONSE_FAMILY_KEYS,
  AUDIO_CUE_IDS,
} from "./registry.ts";

export type {
  AssetRegistry,
  SemanticFamily,
  SemanticFamilies,
  SemanticFamilyKey,
  ResponseFamily,
  ResponseFamilies,
  ResponseFamilyKey,
  AudioCueId,
  TokenPath,
  VisualTokenOverrides,
} from "./registry.ts";

// ─── Audio Manager ──────────────────────────────────────────────────────────

export {
  playSound,
  setAmbient,
  stopAllAmbient,
  setMasterVolume,
  getMasterVolume,
  dispose,
  isValidCueId,
  getRegisteredCueIds,
} from "./audio.ts";

export type { SpaceType } from "./audio.ts";
