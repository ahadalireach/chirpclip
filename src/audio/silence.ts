import type { Span } from '../types';
import { peakLevel, type Envelope } from './pcm';

export interface SpeechOptions {
  /** How far below the loudest moment still counts as speech, in dB. */
  belowPeakDb?: number;
  /** Never count anything quieter than this as speech (0 to 1). */
  floor?: number;
  /** Sounds shorter than this are dropped (clicks, breaths). */
  minSpeech?: number;
  /** Pauses shorter than this stay inside one stretch of speech. */
  minSilence?: number;
  /** Extra time kept before and after each stretch, so word edges are not cut. */
  pad?: number;
}

/** The stretches where someone is talking, from loudness alone. */
export function speechSpans(env: Envelope, options: SpeechOptions = {}): Span[] {
  const { belowPeakDb = 32, floor = 0.004, minSpeech = 0.08, minSilence = 0.25, pad = 0.06 } = options;
  const peak = peakLevel(env);
  if (peak <= floor) return [];
  const threshold = Math.max(floor, peak * Math.pow(10, -belowPeakDb / 20));
  const total = env.values.length * env.hop;

  const raw: Span[] = [];
  let start = -1;
  for (let i = 0; i <= env.values.length; i++) {
    const loud = i < env.values.length && env.values[i] >= threshold;
    if (loud && start < 0) start = i;
    if (!loud && start >= 0) {
      raw.push({ start: start * env.hop, end: i * env.hop });
      start = -1;
    }
  }

  // Join stretches separated by a short pause, then drop the ones that are too short to be speech.
  const joined: Span[] = [];
  for (const span of raw) {
    const last = joined[joined.length - 1];
    if (last && span.start - last.end < minSilence) last.end = span.end;
    else joined.push({ ...span });
  }
  const kept = joined.filter((s) => s.end - s.start >= minSpeech);
  const padded = kept.map((s) => ({ start: Math.max(0, s.start - pad), end: Math.min(total, s.end + pad) }));
  return mergeSpans(padded);
}

/** Sorts spans and joins the ones that touch or overlap (or are closer than `gap`). */
export function mergeSpans(spans: Span[], gap = 0): Span[] {
  const sorted = spans.filter((s) => s.end > s.start).map((s) => ({ ...s })).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.start - last.end <= gap) last.end = Math.max(last.end, span.end);
    else out.push(span);
  }
  return out;
}

/** Total length of a list of spans (after merging overlaps). */
export function totalLength(spans: Span[]): number {
  return mergeSpans(spans).reduce((sum, s) => sum + (s.end - s.start), 0);
}

/** How much of `a` is also covered by `b`, from 0 to 1. */
export function overlapShare(a: Span[], b: Span[]): number {
  const A = mergeSpans(a);
  const B = mergeSpans(b);
  const lengthA = A.reduce((sum, s) => sum + (s.end - s.start), 0);
  if (lengthA === 0) return 0;
  let shared = 0;
  let j = 0;
  for (const s of A) {
    while (j < B.length && B[j].end <= s.start) j++;
    for (let k = j; k < B.length && B[k].start < s.end; k++) {
      shared += Math.max(0, Math.min(s.end, B[k].end) - Math.max(s.start, B[k].start));
    }
  }
  return shared / lengthA;
}
