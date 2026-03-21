/**
 * Howler.js Sound Manager for Swords of Survival.
 *
 * Provides synthesized placeholder audio for iteration-1.
 * All sounds are generated at runtime via a tiny WAV encoder —
 * no external .mp3/.wav files required.
 *
 * Public API:
 *   - playSound(cueId) — fire-and-forget a one-shot sound
 *   - setAmbient(spaceType) — switch ambient loop for hub/spoke
 *   - stopAllAmbient() — silence ambient loops
 *   - setMasterVolume(0–1) — global volume control
 *   - dispose() — tear down all Howl instances
 *
 * @module assets/audio
 */

import { Howl } from "howler";
import type { AudioCueId } from "./registry.ts";

// ─── WAV Generator ──────────────────────────────────────────────────────────

/**
 * Parameters for synthesizing a simple waveform.
 */
interface SynthParams {
  /** Duration in seconds. */
  readonly duration: number;
  /** Base frequency in Hz. */
  readonly frequency: number;
  /** Waveform shape. */
  readonly waveform: "sine" | "square" | "sawtooth" | "noise";
  /** Volume envelope attack time in seconds. */
  readonly attack: number;
  /** Volume envelope decay time in seconds. */
  readonly decay: number;
  /** Sustain level 0–1. */
  readonly sustain: number;
  /** Release time in seconds. */
  readonly release: number;
  /** Peak amplitude 0–1. */
  readonly amplitude: number;
  /** Optional frequency sweep end (Hz). Linearly interpolates from frequency → sweepEnd. */
  readonly sweepEnd?: number;
  /** Sample rate. Defaults to 22050 for small file size. */
  readonly sampleRate?: number;
}

/**
 * Generate a WAV file as a base64 data URI from synthesis parameters.
 * Produces mono 16-bit PCM at the specified sample rate.
 */
function synthesizeWav(params: SynthParams): string {
  const sampleRate = params.sampleRate ?? 22050;
  const numSamples = Math.ceil(params.duration * sampleRate);
  const samples = new Int16Array(numSamples);

  const totalEnvSamples = numSamples;
  const attackSamples = Math.ceil(params.attack * sampleRate);
  const decaySamples = Math.ceil(params.decay * sampleRate);
  const releaseSamples = Math.ceil(params.release * sampleRate);
  const sustainStart = attackSamples + decaySamples;
  const releaseStart = totalEnvSamples - releaseSamples;

  // Simple PRNG for noise waveform (deterministic for consistent output)
  let noiseState = 12345;
  const nextNoise = (): number => {
    noiseState = (noiseState * 1103515245 + 12345) & 0x7fffffff;
    return (noiseState / 0x7fffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // ── Envelope ──
    let env: number;
    if (i < attackSamples) {
      env = attackSamples > 0 ? i / attackSamples : 1;
    } else if (i < sustainStart) {
      const decayProgress = decaySamples > 0 ? (i - attackSamples) / decaySamples : 1;
      env = 1 - (1 - params.sustain) * decayProgress;
    } else if (i < releaseStart) {
      env = params.sustain;
    } else {
      const releaseProgress = releaseSamples > 0 ? (i - releaseStart) / releaseSamples : 1;
      env = params.sustain * (1 - releaseProgress);
    }

    // ── Frequency (with optional sweep) ──
    const freq =
      params.sweepEnd != null
        ? params.frequency + (params.sweepEnd - params.frequency) * (i / numSamples)
        : params.frequency;

    // ── Waveform ──
    let sample: number;
    const phase = (t * freq) % 1;
    switch (params.waveform) {
      case "sine":
        sample = Math.sin(2 * Math.PI * freq * t);
        break;
      case "square":
        sample = phase < 0.5 ? 1 : -1;
        break;
      case "sawtooth":
        sample = 2 * phase - 1;
        break;
      case "noise":
        sample = nextNoise();
        break;
    }

    const value = sample * env * params.amplitude;
    samples[i] = Math.max(-32768, Math.min(32767, Math.round(value * 32767)));
  }

  return encodeWavDataUri(samples, sampleRate);
}

/**
 * Encode Int16Array samples into a base64 WAV data URI.
 */
function encodeWavDataUri(samples: Int16Array, sampleRate: number): string {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = samples.length * (bitsPerSample / 8);
  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");

  // fmt chunk
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data chunk
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  // PCM samples
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(headerSize + i * 2, samples[i], true);
  }

  // Convert to base64
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

// ─── Sound Definitions ──────────────────────────────────────────────────────

/**
 * Synthesis parameters for each audio cue.
 * Tuned for distinct perceptual identity even as placeholders.
 */
const SOUND_DEFS: Record<AudioCueId, SynthParams> = {
  // Movement confirmation — bright, short ascending blip
  move_confirm: {
    duration: 0.12,
    frequency: 660,
    sweepEnd: 880,
    waveform: "sine",
    attack: 0.005,
    decay: 0.04,
    sustain: 0.3,
    release: 0.06,
    amplitude: 0.5,
  },

  // Blocked movement — low, buzzy rejection
  move_blocked: {
    duration: 0.15,
    frequency: 180,
    sweepEnd: 120,
    waveform: "square",
    attack: 0.005,
    decay: 0.03,
    sustain: 0.5,
    release: 0.08,
    amplitude: 0.35,
  },

  // Action confirmation — two-tone ascending chime
  action_confirm: {
    duration: 0.2,
    frequency: 523,
    sweepEnd: 784,
    waveform: "sine",
    attack: 0.01,
    decay: 0.05,
    sustain: 0.4,
    release: 0.1,
    amplitude: 0.45,
  },

  // Action failed — descending low tone
  action_failed: {
    duration: 0.2,
    frequency: 330,
    sweepEnd: 200,
    waveform: "sawtooth",
    attack: 0.005,
    decay: 0.05,
    sustain: 0.3,
    release: 0.1,
    amplitude: 0.3,
  },

  // Damage hit — sharp percussive noise burst
  damage_hit: {
    duration: 0.1,
    frequency: 800,
    waveform: "noise",
    attack: 0.002,
    decay: 0.03,
    sustain: 0.2,
    release: 0.05,
    amplitude: 0.5,
  },

  // Damage taken — lower, longer impact
  damage_taken: {
    duration: 0.18,
    frequency: 200,
    sweepEnd: 100,
    waveform: "noise",
    attack: 0.005,
    decay: 0.05,
    sustain: 0.3,
    release: 0.08,
    amplitude: 0.45,
  },

  // Item pickup — bright rising chime
  item_pickup: {
    duration: 0.15,
    frequency: 880,
    sweepEnd: 1320,
    waveform: "sine",
    attack: 0.005,
    decay: 0.04,
    sustain: 0.3,
    release: 0.07,
    amplitude: 0.4,
  },

  // Door open — low resonant tone
  door_open: {
    duration: 0.3,
    frequency: 220,
    sweepEnd: 330,
    waveform: "sawtooth",
    attack: 0.02,
    decay: 0.1,
    sustain: 0.4,
    release: 0.15,
    amplitude: 0.3,
  },

  // Ambient hub — warm, low drone (loops)
  ambient_hub: {
    duration: 4.0,
    frequency: 110,
    waveform: "sine",
    attack: 0.5,
    decay: 0.5,
    sustain: 0.8,
    release: 1.0,
    amplitude: 0.15,
    sampleRate: 11025,
  },

  // Ambient spoke — tense, cool drone (loops)
  ambient_spoke: {
    duration: 4.0,
    frequency: 82,
    waveform: "sawtooth",
    attack: 0.5,
    decay: 0.5,
    sustain: 0.7,
    release: 1.0,
    amplitude: 0.12,
    sampleRate: 11025,
  },

  // Player join notification
  player_join: {
    duration: 0.2,
    frequency: 440,
    sweepEnd: 660,
    waveform: "sine",
    attack: 0.01,
    decay: 0.05,
    sustain: 0.4,
    release: 0.1,
    amplitude: 0.35,
  },

  // Player leave notification
  player_leave: {
    duration: 0.2,
    frequency: 660,
    sweepEnd: 440,
    waveform: "sine",
    attack: 0.01,
    decay: 0.05,
    sustain: 0.4,
    release: 0.1,
    amplitude: 0.3,
  },

  // System notification — neutral ping
  system_notification: {
    duration: 0.15,
    frequency: 1000,
    waveform: "sine",
    attack: 0.005,
    decay: 0.04,
    sustain: 0.3,
    release: 0.07,
    amplitude: 0.25,
  },
} as const;

// ─── Lazy Howl Instance Cache ───────────────────────────────────────────────

/** Cached Howl instances, created lazily on first use. */
const howlCache = new Map<AudioCueId, Howl>();

/** Pre-generated WAV data URIs, created lazily on first use. */
const wavCache = new Map<AudioCueId, string>();

/**
 * Get or create the WAV data URI for a cue.
 */
function getWavSrc(cueId: AudioCueId): string {
  let src = wavCache.get(cueId);
  if (src == null) {
    src = synthesizeWav(SOUND_DEFS[cueId]);
    wavCache.set(cueId, src);
  }
  return src;
}

/** Ambient cue IDs that should loop. */
const AMBIENT_CUES = new Set<AudioCueId>(["ambient_hub", "ambient_spoke"]);

/**
 * Get or create a Howl instance for the given cue.
 */
function getHowl(cueId: AudioCueId): Howl {
  let howl = howlCache.get(cueId);
  if (howl == null) {
    howl = new Howl({
      src: [getWavSrc(cueId)],
      loop: AMBIENT_CUES.has(cueId),
      volume: AMBIENT_CUES.has(cueId) ? 0.3 : 0.7,
      preload: true,
    });
    howlCache.set(cueId, howl);
  }
  return howl;
}

// ─── Space Type ─────────────────────────────────────────────────────────────

/** Space types that determine ambient audio. */
export type SpaceType = "hub" | "spoke";

// ─── Active Ambient State ───────────────────────────────────────────────────

let activeAmbientCue: AudioCueId | null = null;

// ─── Master Volume ──────────────────────────────────────────────────────────

let masterVolume = 1.0;

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Play a one-shot sound by its cue ID.
 * No-op if the cue ID is null or invalid.
 *
 * @param cueId - The audio cue identifier from the registry
 */
export function playSound(cueId: AudioCueId | null): void {
  if (cueId == null) return;
  if (!(cueId in SOUND_DEFS)) return;

  const howl = getHowl(cueId);
  howl.volume(0.7 * masterVolume);
  howl.play();
}

/**
 * Switch ambient loop to match the current space type.
 * Crossfades between hub and spoke ambience.
 *
 * @param spaceType - "hub" or "spoke"
 */
export function setAmbient(spaceType: SpaceType): void {
  const targetCue: AudioCueId = spaceType === "hub" ? "ambient_hub" : "ambient_spoke";

  if (activeAmbientCue === targetCue) return;

  // Fade out current ambient
  if (activeAmbientCue != null) {
    const currentHowl = howlCache.get(activeAmbientCue);
    if (currentHowl != null) {
      currentHowl.fade(currentHowl.volume(), 0, 1000);
      const cueToStop = activeAmbientCue;
      setTimeout(() => {
        const h = howlCache.get(cueToStop);
        if (h != null) h.stop();
      }, 1050);
    }
  }

  // Fade in new ambient
  activeAmbientCue = targetCue;
  const newHowl = getHowl(targetCue);
  newHowl.volume(0);
  newHowl.play();
  newHowl.fade(0, 0.3 * masterVolume, 1000);
}

/**
 * Stop all ambient loops immediately.
 */
export function stopAllAmbient(): void {
  for (const cueId of AMBIENT_CUES) {
    const howl = howlCache.get(cueId);
    if (howl != null) {
      howl.stop();
    }
  }
  activeAmbientCue = null;
}

/**
 * Set the master volume for all sounds.
 *
 * @param volume - Value between 0 (silent) and 1 (full volume)
 */
export function setMasterVolume(volume: number): void {
  masterVolume = Math.max(0, Math.min(1, volume));
}

/**
 * Get the current master volume.
 */
export function getMasterVolume(): number {
  return masterVolume;
}

/**
 * Tear down all Howl instances and clear caches.
 * Call on app unmount or when switching audio contexts.
 */
export function dispose(): void {
  stopAllAmbient();
  for (const howl of howlCache.values()) {
    howl.unload();
  }
  howlCache.clear();
  wavCache.clear();
  masterVolume = 1.0;
}

/**
 * Check if an audio cue ID has a registered sound definition.
 * Useful for validating registry references.
 */
export function isValidCueId(cueId: string): cueId is AudioCueId {
  return cueId in SOUND_DEFS;
}

/**
 * Get all registered audio cue IDs.
 */
export function getRegisteredCueIds(): readonly AudioCueId[] {
  return Object.keys(SOUND_DEFS) as AudioCueId[];
}
