import type { Pcm, Span } from '../types';
import { mergeSpans } from './silence';

/** The tone is very quiet, far under the voices (which are brought to about 0.1): it only marks the spot. */
export const SOFT = 0.01;

/** A low, round pitch. The usual 1000 Hz beep is sharp on the ear, most of all in headphones. */
export const PITCH = 440;

/** How long the tone takes to swell in and to die away, in seconds. */
export const SWELL = 0.12;

export interface BleepOptions {
  /** Pitch of the tone in Hz. */
  tone?: number;
  /** Loudness of the tone, 0 to 1. 0 leaves only silence where the word was. */
  level?: number;
  /** Length of the fade of the voices around each bleep, in seconds. */
  fade?: number;
  /** Length of the tone's own fade in and out, in seconds. Short bleeps use less. */
  swell?: number;
}

/**
 * Replaces the sound in every span with a tone, on every channel.
 * Inside a span nothing of the original is left: the fades happen just outside it,
 * so a private word can't be heard under the tone or at its edges.
 */
export function applyBleeps(pcm: Pcm, spans: Span[], options: BleepOptions = {}): Pcm {
  const { tone = PITCH, level = SOFT, fade = 0.012, swell = SWELL } = options;
  const rate = pcm.sampleRate;
  const length = pcm.channels.length ? pcm.channels[0].length : 0;
  const fadeSamples = Math.max(1, Math.round(fade * rate));
  const ranges = mergeSpans(spans)
    .map((s) => ({ from: Math.max(0, Math.floor(s.start * rate)), to: Math.min(length, Math.ceil(s.end * rate)) }))
    .filter((r) => r.to > r.from);
  const channels = pcm.channels.map((source) => {
    const out = new Float32Array(source);
    for (const { from, to } of ranges) {
      // The original fades out before the span and back in after it.
      for (let k = 1; k <= fadeSamples; k++) {
        const before = from - k;
        if (before >= 0) out[before] *= Math.min(1, (k - 1) / fadeSamples);
        const after = to - 1 + k;
        if (after < length) out[after] *= Math.min(1, (k - 1) / fadeSamples);
      }
      // The tone swells in and dies away inside the span, so it never starts with a jolt.
      const count = to - from;
      const rise = Math.max(1, Math.min(swell * rate, count * 0.4));
      for (let i = 0; i < count; i++) {
        const near = Math.min(1, (i + 1) / rise, (count - i) / rise);
        const edge = 0.5 - 0.5 * Math.cos(Math.PI * near);
        out[from + i] = Math.sin((2 * Math.PI * tone * i) / rate) * level * edge;
      }
    }
    return out;
  });
  return { sampleRate: rate, channels };
}
