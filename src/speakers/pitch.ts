import { resample } from '../audio/pcm';

/*
 * How high a voice is. Used to tell two speakers apart when a recording has everyone on one channel.
 * Plain autocorrelation: good enough to separate two voices, and it still works on phone sound, where the
 * lowest tone itself is filtered out but its rhythm is not.
 */

/** Pitch is measured on sound at this rate: plenty for voices, and quick. */
export const PITCH_RATE = 8000;
const LOWEST = 65;
const HIGHEST = 340;
const FRAME = 0.048;
const HOP = 0.016;

/** The sound prepared for pitch measuring. Make it once per recording. */
export function forPitch(samples: Float32Array, rate: number): Float32Array {
  return rate === PITCH_RATE ? samples : resample(samples, rate, PITCH_RATE);
}

/** The pitch of one short frame in hertz, or null where the frame has no clear tone (silence, "s", "f", noise). */
export function framePitch(frame: Float32Array, rate = PITCH_RATE, floor = 0.003): number | null {
  const n = frame.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += frame[i];
  mean /= n;
  let power = 0;
  for (let i = 0; i < n; i++) power += (frame[i] - mean) * (frame[i] - mean);
  if (Math.sqrt(power / n) < floor) return null;

  const shortest = Math.floor(rate / HIGHEST);
  const longest = Math.min(n - 2, Math.ceil(rate / LOWEST));
  const scores = new Float32Array(longest + 1);
  let best = 0;
  for (let lag = shortest; lag <= longest; lag++) {
    let sum = 0;
    let a = 0;
    let b = 0;
    for (let i = 0; i + lag < n; i++) {
      const x = frame[i] - mean;
      const y = frame[i + lag] - mean;
      sum += x * y;
      a += x * x;
      b += y * y;
    }
    const score = a > 0 && b > 0 ? sum / Math.sqrt(a * b) : 0;
    scores[lag] = score;
    if (score > best) best = score;
  }
  if (best < 0.55) return null;
  // The first strong peak, not the strongest: twice the true period scores just as well.
  for (let lag = shortest + 1; lag < longest; lag++) {
    if (scores[lag] >= best * 0.9 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) {
      // A finer place between the samples.
      const [l, c, r] = [scores[lag - 1], scores[lag], scores[lag + 1]];
      const bend = l - 2 * c + r;
      const shift = bend < 0 ? (0.5 * (l - r)) / bend : 0;
      return rate / (lag + shift);
    }
  }
  return null;
}

/**
 * The usual pitch of the voice between two moments, in hertz: the middle value over its frames.
 * `prepared` comes from `forPitch`. Null when there is too little clear tone to say.
 */
export function pitchBetween(prepared: Float32Array, from: number, to: number, minFrames = 3): number | null {
  const size = Math.round(FRAME * PITCH_RATE);
  const hop = Math.round(HOP * PITCH_RATE);
  const first = Math.max(0, Math.floor(from * PITCH_RATE));
  const last = Math.min(prepared.length, Math.ceil(to * PITCH_RATE)) - size;
  const found: number[] = [];
  for (let at = first; at <= last; at += hop) {
    const pitch = framePitch(prepared.subarray(at, at + size));
    if (pitch !== null) found.push(pitch);
  }
  if (found.length < minFrames) return null;
  found.sort((a, b) => a - b);
  return found[Math.floor(found.length / 2)];
}
