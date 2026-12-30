import type { Pcm, Span } from '../types';
import { mergeSpans } from './silence';

/** The tone sits well under the voices (which are brought to about 0.1): it marks the spot without making anyone jump. */
export const SOFT = 0.05;

export interface BleepOptions {
  /** Pitch of the tone in Hz. */
  tone?: number;
  /** Loudness of the tone, 0 to 1. 0 leaves only silence where the word was. */
  level?: number;
  /** Length of the fade around each bleep, in seconds. */
  fade?: number;
}

/**
 * Replaces the sound in every span with a tone, on every channel.
 * Inside a span nothing of the original is left: the fades happen just outside it,
 * so a private word can't be heard under the tone or at its edges.
 */
export function applyBleeps(pcm: Pcm, spans: Span[], options: BleepOptions = {}): Pcm {
  const { tone = 1000, level = SOFT, fade = 0.012 } = options;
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
      // The tone, with soft edges so it doesn't click.
      const count = to - from;
      for (let i = 0; i < count; i++) {
        const edge = Math.min(1, (i + 1) / fadeSamples, (count - i) / fadeSamples);
        out[from + i] = Math.sin((2 * Math.PI * tone * i) / rate) * level * edge;
      }
    }
    return out;
  });
  return { sampleRate: rate, channels };
}
