import type { Speaker, Word } from '../types';
import { forPitch, pitchBetween } from './pitch';

/*
 * Who said what, for a recording with everyone on one channel. The words are cut into stretches at the
 * pauses, each stretch gets the pitch of its voice, and the stretches fall into a higher and a lower group.
 * The group that speaks first is the agent (the agent answers the call); one tap swaps them.
 * It is a good first guess, not a promise: the Review step lets a person fix any line.
 */

export interface Apart {
  words: Word[];
  /** False when the two voices could not be told apart by pitch. The speakers then simply take turns at the longer pauses. */
  confident: boolean;
  /** The usual pitch of each voice in hertz, when it was found. */
  pitch: Record<Speaker, number> | null;
}

export interface ApartOptions {
  /** A pause this long between two words starts a new stretch. */
  pause?: number;
  /** The two groups must be at least this far apart (as a ratio, 1.18 = 18%) to be believed. */
  apart?: number;
}

export function tellApart(samples: Float32Array, rate: number, words: Word[], options: ApartOptions = {}): Apart {
  const { pause = 0.35, apart = 1.18 } = options;
  const ordered = [...words].sort((a, b) => a.start - b.start);
  if (!ordered.length) return { words: [], confident: false, pitch: null };

  // Stretches: runs of words with no real pause inside.
  const stretches: { from: number; to: number; first: number; last: number; pitch: number | null; group: number }[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const current = stretches[stretches.length - 1];
    if (current && ordered[i].start - ordered[i - 1].end < pause) {
      current.to = Math.max(current.to, ordered[i].end);
      current.last = i;
    } else stretches.push({ from: ordered[i].start, to: ordered[i].end, first: i, last: i, pitch: null, group: -1 });
  }
  const prepared = forPitch(samples, rate);
  for (const stretch of stretches) stretch.pitch = pitchBetween(prepared, stretch.from, stretch.to);

  const pitched = stretches.filter((s) => s.pitch !== null);
  const split = pitched.length >= 2 ? twoGroups(pitched.map((s) => Math.log2(s.pitch!))) : null;
  const believable = split !== null && split.high - split.low >= Math.log2(apart) && split.spread < (split.high - split.low) / 2.5;

  if (!believable) {
    // No clear difference: take turns at the longer pauses, the agent first.
    let speaker: Speaker = 'agent';
    const out = ordered.map((word, i) => {
      if (i > 0 && word.start - ordered[i - 1].end >= 0.6) speaker = speaker === 'agent' ? 'caller' : 'agent';
      return { ...word, speaker };
    });
    return { words: out, confident: false, pitch: null };
  }

  const border = (split.low + split.high) / 2;
  for (const stretch of stretches) if (stretch.pitch !== null) stretch.group = Math.log2(stretch.pitch) > border ? 1 : 0;
  // A stretch with no clear tone (a short "No," or "Mm") goes with the stretch nearest in time.
  for (const stretch of stretches) {
    if (stretch.group !== -1) continue;
    let nearest = -1;
    let distance = Infinity;
    for (const other of stretches) {
      if (other.pitch === null) continue;
      const gap = other.from >= stretch.to ? other.from - stretch.to : stretch.from - other.to;
      if (gap < distance) {
        distance = gap;
        nearest = other.group;
      }
    }
    stretch.group = nearest;
  }
  const agentGroup = stretches[0].group;
  const out = ordered.map((word) => ({ ...word }));
  for (const stretch of stretches) for (let i = stretch.first; i <= stretch.last; i++) out[i].speaker = stretch.group === agentGroup ? 'agent' : 'caller';
  const hz = (value: number) => Math.round(2 ** value);
  const pitch = agentGroup === 1 ? { agent: hz(split.high), caller: hz(split.low) } : { agent: hz(split.low), caller: hz(split.high) };
  return { words: out, confident: true, pitch };
}

/** Splits numbers into a low and a high group. Returns their middles and how wide the groups are. */
function twoGroups(values: number[]): { low: number; high: number; spread: number } | null {
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high === low) return null;
  for (let round = 0; round < 20; round++) {
    const border = (low + high) / 2;
    const lows = values.filter((v) => v <= border);
    const highs = values.filter((v) => v > border);
    if (!lows.length || !highs.length) return null;
    const nextLow = lows.reduce((a, b) => a + b, 0) / lows.length;
    const nextHigh = highs.reduce((a, b) => a + b, 0) / highs.length;
    if (nextLow === low && nextHigh === high) break;
    low = nextLow;
    high = nextHigh;
  }
  const border = (low + high) / 2;
  let sum = 0;
  for (const v of values) sum += (v - (v <= border ? low : high)) ** 2;
  return { low, high, spread: Math.sqrt(sum / values.length) };
}
