import type { Pcm, Span, Word } from '../types';
import { mergeSpans } from '../audio/silence';

/*
 * A clip is a cut of the recording: a chosen stretch, with long pauses shortened.
 * `planCut` decides which pieces of the recording are kept and where each lands in the clip;
 * the other functions move words and sound through the same cut, so captions stay in step.
 */

/**
 * Two ways to shorten pauses.
 * `natural` only shortens waits long enough to feel like dead air (a lookup, a hold), so the time an agent
 * takes to answer stays as it was recorded. `tight` shortens every gap: quicker to watch, but replies
 * look faster than they were, so it is a choice the person makes, never the default.
 */
export const PAUSES = {
  natural: { maxPause: 1.5, keepPause: 0.9 },
  tight: { maxPause: 0.7, keepPause: 0.45 },
} as const;

export interface CutOptions {
  /** Where the clip starts in the recording, in seconds. */
  from?: number;
  /** Where it ends. */
  to?: number;
  /** Shorten long pauses. */
  trimSilence?: boolean;
  /** Pauses longer than this are shortened. */
  maxPause?: number;
  /** ...to this length. */
  keepPause?: number;
  /** Quiet kept before the first word and after the last one. */
  lead?: number;
  tail?: number;
}

/** A kept piece of the recording and where it starts in the clip. */
export interface Piece {
  start: number;
  end: number;
  at: number;
}

export interface Cut {
  pieces: Piece[];
  /** Length of the clip in seconds. */
  duration: number;
}

/** Decides what is kept. `speech` is every stretch where anyone talks, in recording time. */
export function planCut(speech: Span[], total: number, options: CutOptions = {}): Cut {
  const { trimSilence = true, maxPause = PAUSES.natural.maxPause, keepPause = PAUSES.natural.keepPause, lead = 0.25, tail = 0.45 } = options;
  const from = clamp(options.from ?? 0, 0, total);
  const to = clamp(options.to ?? total, from, total);
  if (to - from <= 0) return { pieces: [], duration: 0 };

  let kept: Span[];
  const inside = mergeSpans(speech)
    .map((s) => ({ start: Math.max(from, s.start), end: Math.min(to, s.end) }))
    .filter((s) => s.end > s.start);
  if (!trimSilence || inside.length === 0) {
    kept = [{ start: from, end: to }];
  } else {
    kept = [];
    for (const [i, span] of inside.entries()) {
      const previous = inside[i - 1];
      const next = inside[i + 1];
      const gapBefore = span.start - (previous ? previous.end : from);
      const gapAfter = (next ? next.start : to) - span.end;
      // Keep the whole pause when it is short; otherwise keep a part of it on each side.
      const before = previous ? (gapBefore > maxPause ? keepPause / 2 : gapBefore / 2) : Math.min(gapBefore, lead);
      const after = next ? (gapAfter > maxPause ? keepPause / 2 : gapAfter / 2) : Math.min(gapAfter, tail);
      kept.push({ start: span.start - before, end: span.end + after });
    }
    kept = mergeSpans(kept, 1e-6);
  }

  const pieces: Piece[] = [];
  let at = 0;
  for (const span of kept) {
    pieces.push({ start: span.start, end: span.end, at });
    at += span.end - span.start;
  }
  return { pieces, duration: at };
}

/** Where the clip jumps over removed time: the moment in the clip, and how many seconds were taken out there. */
export function jumps(cut: Cut): { at: number; removed: number }[] {
  const out: { at: number; removed: number }[] = [];
  for (let i = 1; i < cut.pieces.length; i++) out.push({ at: cut.pieces[i].at, removed: cut.pieces[i].start - cut.pieces[i - 1].end });
  return out;
}

/** Recording time → clip time. `null` when that moment was cut out. */
export function mapTime(cut: Cut, time: number): number | null {
  for (const piece of cut.pieces) {
    if (time >= piece.start && time <= piece.end) return piece.at + (time - piece.start);
  }
  return null;
}

/** Clip time → recording time. */
export function sourceTime(cut: Cut, time: number): number {
  for (const piece of cut.pieces) {
    const length = piece.end - piece.start;
    if (time <= piece.at + length) return piece.start + Math.max(0, time - piece.at);
  }
  const last = cut.pieces[cut.pieces.length - 1];
  return last ? last.end : 0;
}

/** The words that are in the clip, with clip times. A word is kept when its middle is. */
export function mapWords(cut: Cut, words: Word[]): Word[] {
  const out: Word[] = [];
  for (const word of words) {
    const middle = (word.start + word.end) / 2;
    const piece = cut.pieces.find((p) => middle >= p.start && middle <= p.end);
    if (!piece) continue;
    const start = piece.at + (clamp(word.start, piece.start, piece.end) - piece.start);
    const end = piece.at + (clamp(word.end, piece.start, piece.end) - piece.start);
    out.push({ ...word, start, end: Math.max(end, start + 0.02) });
  }
  return out;
}

/** Spans (for example bleeps) moved into clip time; parts that were cut out are dropped. */
export function mapSpans(cut: Cut, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const span of spans) {
    for (const piece of cut.pieces) {
      const start = Math.max(span.start, piece.start);
      const end = Math.min(span.end, piece.end);
      if (end > start) out.push({ start: piece.at + (start - piece.start), end: piece.at + (end - piece.start) });
    }
  }
  return mergeSpans(out, 1e-6);
}

/** The sound of the clip: the kept pieces joined, with a tiny fade at each join so cuts don't click. */
export function cutPcm(pcm: Pcm, cut: Cut, fade = 0.004): Pcm {
  const rate = pcm.sampleRate;
  const total = Math.round(cut.duration * rate);
  const fadeSamples = Math.max(1, Math.round(fade * rate));
  const channels = pcm.channels.map((source) => {
    const out = new Float32Array(total);
    for (const piece of cut.pieces) {
      const from = Math.round(piece.start * rate);
      const at = Math.round(piece.at * rate);
      const count = Math.min(Math.round((piece.end - piece.start) * rate), source.length - from, total - at);
      for (let i = 0; i < count; i++) {
        const edge = cut.pieces.length > 1 ? Math.min(1, (i + 1) / fadeSamples, (count - i) / fadeSamples) : 1;
        out[at + i] = source[from + i] * edge;
      }
    }
    return out;
  });
  return { sampleRate: rate, channels };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
