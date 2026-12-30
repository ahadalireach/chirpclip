import { fromChunks, type TimedChunk } from '../transcript/words';
import type { Span, Speaker, Word } from '../types';

/*
 * The planning around the speech model: which audio it gets, and how its answers become words in
 * recording time. No browser and no model needed, so this is tested in Node.
 *
 * On a call each side is silent while the other talks. Sending those silences would waste most of every
 * 30 seconds the model takes at a time, and silence is where speech models make words up. So the stretches
 * where one side talks are put end to end with a short pause between them, and the times that come back
 * are moved to where each stretch really was.
 */

/** The sample rate the speech model listens at. */
export const ASR_RATE = 16000;
/** The model takes 30 seconds at a time; a little room is left over. */
export const MAX_PIECE = 28;
/** The pause put between two stretches of speech, in seconds. */
export const GAP = 0.3;

/** One go for the model: stretches of the recording, in order, to be heard back to back. */
export interface Piece {
  parts: Span[];
}

/**
 * Packs the stretches of speech into pieces of at most `max` seconds.
 * `quietest(from, to)` may return the best moment to cut a stretch that is too long on its own.
 */
export function pieces(speech: Span[], total: number, options: { max?: number; pad?: number; quietest?: (from: number, to: number) => number } = {}): Piece[] {
  const { max = MAX_PIECE, pad = 0.15, quietest } = options;
  const padded = speech
    .filter((s) => s.end > s.start)
    .map((s) => ({ start: Math.max(0, s.start - pad), end: Math.min(total, s.end + pad) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const span of padded) {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }

  // A stretch longer than one piece is cut where it is quietest, or simply at the limit.
  const fitting: Span[] = [];
  for (const span of merged) {
    let start = span.start;
    while (span.end - start > max) {
      const limit = start + max;
      const wanted = quietest ? quietest(limit - 6, limit) : limit;
      const at = Math.min(limit, Math.max(start + max / 2, wanted));
      fitting.push({ start, end: at });
      start = at;
    }
    if (span.end - start > 0.02) fitting.push({ start, end: span.end });
  }

  const out: Piece[] = [];
  let length = 0;
  for (const span of fitting) {
    const size = span.end - span.start;
    const current = out[out.length - 1];
    if (current && length + GAP + size <= max) {
      current.parts.push(span);
      length += GAP + size;
    } else {
      out.push({ parts: [span] });
      length = size;
    }
  }
  return out;
}

/** How long a piece sounds, pauses included. */
export function lengthOf(piece: Piece): number {
  return piece.parts.reduce((sum, part) => sum + (part.end - part.start), 0) + GAP * Math.max(0, piece.parts.length - 1);
}

/** How much speech a piece holds, pauses left out. */
export function speechIn(piece: Piece): number {
  return piece.parts.reduce((sum, part) => sum + (part.end - part.start), 0);
}

/** The sound of a piece: its stretches back to back, with a short silence between them and soft edges. */
export function join(samples: Float32Array, piece: Piece, rate = ASR_RATE): Float32Array {
  const gap = Math.round(GAP * rate);
  const fade = Math.round(0.005 * rate);
  const ranges = piece.parts.map((part) => {
    const from = Math.min(samples.length, Math.max(0, Math.round(part.start * rate)));
    const to = Math.min(samples.length, Math.max(from, Math.round(part.end * rate)));
    return { from, to };
  });
  const total = ranges.reduce((sum, r) => sum + (r.to - r.from), 0) + gap * Math.max(0, ranges.length - 1);
  const out = new Float32Array(total);
  let at = 0;
  for (const { from, to } of ranges) {
    const count = to - from;
    out.set(samples.subarray(from, to), at);
    const edge = Math.min(fade, Math.floor(count / 2));
    for (let i = 0; i < edge; i++) {
      out[at + i] *= i / edge;
      out[at + count - 1 - i] *= i / edge;
    }
    at += count + gap;
  }
  return out;
}

/**
 * A moment in a piece's own time as a moment in the recording, and the stretch it falls in.
 * A moment inside a pause belongs to the stretch after it when it starts something, to the one before when it ends something.
 */
export function locate(piece: Piece, time: number, edge: 'start' | 'end' = 'start'): { part: number; time: number } {
  let offset = 0;
  for (let i = 0; i < piece.parts.length; i++) {
    const part = piece.parts[i];
    const size = part.end - part.start;
    if (time < offset + size) return { part: i, time: part.start + Math.max(0, time - offset) };
    const next = piece.parts[i + 1];
    if (!next) return { part: i, time: part.end };
    if (time < offset + size + GAP) return edge === 'end' ? { part: i, time: part.end } : { part: i + 1, time: next.start };
    offset += size + GAP;
  }
  return { part: 0, time: 0 };
}

/**
 * The model's answer for one piece, as words in recording time. Every time is first moved to where its
 * stretch really was; cleaning comes after, so a number said with pauses and returned in halves
 * ("415" + "-55" + "-0142") becomes one word that runs across those pauses.
 */
export function wordsOf(chunks: TimedChunk[], piece: Piece, speaker: Speaker): Word[] {
  if (!piece.parts.length) return [];
  const length = lengthOf(piece);
  const usable = (time: unknown): time is number => typeof time === 'number' && Number.isFinite(time) && time >= 0 && time <= length + 0.02;
  const placed: TimedChunk[] = chunks.map((chunk) => {
    const [from, to] = chunk.timestamp ?? [NaN, null];
    if (!usable(from)) return { text: chunk.text, timestamp: [NaN, null] };
    const start = locate(piece, from, 'start');
    let end: number | null = null;
    if (usable(to)) {
      const stop = locate(piece, to, 'end');
      // The model lets a word run on until the next one starts. Across a pause that is wrong: it ends with its own stretch.
      if (stop.part > start.part) end = piece.parts[start.part].end;
      else if (stop.part === start.part && stop.time > start.time) end = stop.time;
    }
    return { text: chunk.text, timestamp: [start.time, end] };
  });
  return fromChunks(placed, speaker, 0, piece.parts[piece.parts.length - 1].end);
}

/**
 * Fits the words of one speaker, in order, to where that speaker really talks. Speech models stretch a
 * word's end across the pause that follows it, or end it too early, and now and then invent a word in a
 * quiet spot: ends are moved to the end of the speech, and words that sit where nobody speaks are dropped.
 */
export function fitToSpeech(words: Word[], speech: Span[], tolerance = 0.35): Word[] {
  const spans = speech.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  if (!spans.length) return [];
  const out: Word[] = [];
  const homes: Span[] = [];
  for (const word of words) {
    // The stretch of speech the word starts in; else the nearest one, if it is close.
    let home: Span | null = null;
    let distance = Infinity;
    for (const span of spans) {
      const gap = word.start < span.start ? span.start - word.start : word.start > span.end ? word.start - span.end : 0;
      if (gap < distance) {
        distance = gap;
        home = span;
      }
    }
    if (!home || distance > tolerance) continue;
    const start = Math.min(Math.max(word.start, home.start), Math.max(home.start, home.end - 0.06));
    // A word put together from halves can run across a pause: it ends with the last speech it reaches.
    let last = home;
    for (const span of spans) if (span.start > home.start && span.start < word.end - 0.02) last = span;
    const end = Math.max(start + 0.06, Math.min(word.end, last.end));
    out.push({ ...word, start, end });
    homes.push(last);
  }
  // The other way round too: speech models end the last word before a pause too early. The speech that is
  // left until the pause is still that word (unless it is so much that words must be missing).
  for (let i = 0; i < out.length; i++) {
    const until = homes[i].end - 0.05;
    const left = until - out[i].end;
    const nextIsLater = i + 1 >= out.length || out[i + 1].start >= homes[i].end;
    if (nextIsLater && left > 0 && left <= 0.8) out[i].end = until;
  }
  return out;
}

/** Everyone's words in the order they were said. */
export function inOrder(...lists: Word[][]): Word[] {
  return lists.flat().sort((a, b) => a.start - b.start || a.end - b.end);
}

/** How far along the work is, counted in seconds of speech already done. */
export function progressOf(done: Piece[], all: Piece[]): number {
  const length = (list: Piece[]) => list.reduce((sum, piece) => sum + speechIn(piece), 0);
  const total = length(all);
  return total > 0 ? Math.min(1, length(done) / total) : 1;
}
