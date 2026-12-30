import type { Pcm, Span } from '../types';
import { envelope, type Envelope } from './pcm';
import { overlapShare, speechSpans, totalLength } from './silence';

export interface ChannelReport {
  /**
   * `split`: one speaker per channel, so who said what is known for sure.
   * `mixed`: everyone on one channel (or both channels carry the same sound).
   */
  kind: 'split' | 'mixed';
  /** For `split`: the channel that talks first. On calls the agent answers, that's the agent. */
  first: number;
  /** Speech per channel (two entries for `split`, one for `mixed`). */
  speech: Span[][];
  /** Loudness per channel, same order as `speech`. */
  envelopes: Envelope[];
}

/** Works out whether a recording keeps its two speakers on separate channels. */
export function inspectChannels(pcm: Pcm): ChannelReport {
  const mixed = (): ChannelReport => {
    const length = pcm.channels.length ? pcm.channels[0].length : 0;
    const mono = new Float32Array(length);
    for (const channel of pcm.channels) for (let i = 0; i < length; i++) mono[i] += channel[i] / pcm.channels.length;
    const env = envelope(mono, pcm.sampleRate);
    return { kind: 'mixed', first: 0, speech: [speechSpans(env)], envelopes: [env] };
  };
  if (pcm.channels.length < 2) return mixed();

  const [a, b] = pcm.channels;
  // The same sound on both sides (a mono call saved as stereo).
  let difference = 0;
  let energy = 0;
  const step = Math.max(1, Math.floor(a.length / 200000));
  for (let i = 0; i < a.length; i += step) {
    const d = a[i] - b[i];
    difference += d * d;
    energy += a[i] * a[i] + b[i] * b[i];
  }
  if (energy === 0 || difference / energy < 0.02) return mixed();

  const envA = envelope(a, pcm.sampleRate);
  const envB = envelope(b, pcm.sampleRate);
  const speechA = speechSpans(envA);
  const speechB = speechSpans(envB);
  const lengthA = totalLength(speechA);
  const lengthB = totalLength(speechB);
  // One side is (nearly) empty, or both sides talk at the same moments: not a clean split.
  if (Math.min(lengthA, lengthB) < 0.4) return mixed();
  if (overlapShare(speechA, speechB) > 0.6 && overlapShare(speechB, speechA) > 0.6) return mixed();

  const first = (speechA[0]?.start ?? Infinity) <= (speechB[0]?.start ?? Infinity) ? 0 : 1;
  return { kind: 'split', first, speech: [speechA, speechB], envelopes: [envA, envB] };
}
