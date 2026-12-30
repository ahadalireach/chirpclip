import type { Speaker, Word } from '../types';

/** A word with times the way speech models return it. The end can be missing on the last word. */
export interface TimedChunk {
  text: string;
  timestamp: [number, number | null];
}

/** The shortest time a word is given, so captions never flash by. */
const MIN_WORD = 0.06;

/**
 * Cleans the word list a speech model returns: trims, drops empties, glues stray punctuation and cut-off word
 * halves to the word before them, repairs missing or impossible times, and moves everything by `offset` (the place of this piece
 * of audio in the whole recording). `limit` is where that piece ends.
 */
export function fromChunks(chunks: TimedChunk[], speaker: Speaker, offset = 0, limit = Infinity): Word[] {
  const raw: { text: string; start: number; end: number }[] = [];
  for (const chunk of chunks) {
    const text = chunk.text.replace(/\s+/g, ' ').trim();
    // Nothing, or a dash standing alone: not a word.
    if (!text || /^[-–—]+$/.test(text)) continue;
    if (/^[.,!?;:…)\]"']+$/.test(text)) {
      if (raw.length) raw[raw.length - 1].text += text;
      continue;
    }
    // The second half of a word the model cut in two ("o" + "'clock", "415" + "-55", "10" + ".30"). It comes with no space in front.
    if (raw.length && /^(['’-][\p{L}\p{N}]|[.:,]\d)/u.test(chunk.text)) {
      const last = raw[raw.length - 1];
      last.text += text;
      last.end = timeOf(chunk.timestamp?.[1], offset, limit);
      continue;
    }
    raw.push({ text, start: timeOf(chunk.timestamp?.[0], offset, limit), end: timeOf(chunk.timestamp?.[1], offset, limit) });
  }
  if (!raw.length) return [];

  const starts = repairStarts(raw.map((r) => r.start), raw.map((r) => r.text), offset, limit);
  return raw.map((r, i) => {
    const start = starts[i];
    let end = Number.isFinite(r.end) && r.end > start ? r.end : start + estimate(r.text);
    // A word ends before the next one starts, but never so soon that it can't be read.
    if (i + 1 < raw.length && end > starts[i + 1]) end = starts[i + 1];
    if (end < start + MIN_WORD) end = start + MIN_WORD;
    if (end > limit) end = Math.max(start + 0.01, limit);
    return { text: r.text, start, end, speaker };
  });
}

/** A time from the model, moved to recording time. NaN when it is missing or outside the piece of audio. */
function timeOf(value: number | null | undefined, offset: number, limit: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return NaN;
  const time = value + offset;
  return time > limit ? NaN : time;
}

/**
 * Makes start times run forwards. A speech model now and then returns one wild time; pushing every later
 * word past it would wreck the captions. So the longest run of times that already go forwards is trusted,
 * and the few that don't fit are placed between their neighbours.
 */
function repairStarts(starts: number[], texts: string[], offset: number, limit: number): number[] {
  const trusted = longestRising(starts);
  const out = new Array<number>(starts.length).fill(NaN);
  for (const i of trusted) out[i] = starts[i];
  const latest = Number.isFinite(limit) ? Math.max(offset, limit - MIN_WORD) : Infinity;

  let previous = -1;
  for (let t = 0; t <= trusted.length; t++) {
    const next = t < trusted.length ? trusted[t] : starts.length;
    for (let i = previous + 1; i < next; i++) {
      if (previous >= 0 && next < starts.length) {
        // Between two trusted words: spread evenly.
        out[i] = out[previous] + ((out[next] - out[previous]) * (i - previous)) / (next - previous);
      } else if (previous >= 0) {
        // After the last trusted word: one after another at speaking speed.
        out[i] = out[i - 1] + estimate(texts[i - 1]);
      } else if (next < starts.length) {
        // Before the first trusted word: counted back from it.
        let back = 0;
        for (let k = i; k < next; k++) back += estimate(texts[k]);
        out[i] = Math.max(offset, out[next] - back);
      } else {
        // No usable times at all.
        out[i] = i === 0 ? offset : out[i - 1] + estimate(texts[i - 1]);
      }
    }
    previous = next;
  }
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.min(latest, Math.max(offset, out[i]));
    if (i > 0 && out[i] < out[i - 1]) out[i] = out[i - 1];
  }
  return out;
}

/** Positions of the longest run of values that never goes down (missing values are skipped). */
function longestRising(values: number[]): number[] {
  const tails: number[] = [];
  const before = new Array<number>(values.length).fill(-1);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (values[tails[mid]] <= v) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out: number[] = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = before[k]) out.push(k);
  return out.reverse();
}

/** Rough speaking time of a word, used when a model gives no usable time. */
function estimate(text: string): number {
  return Math.min(0.9, 0.12 + text.length * 0.055);
}

/**
 * Gives every word of a sentence a time between `start` and `end`, longer words getting more time.
 * For transcripts that only come with a time per line.
 */
export function spreadWords(text: string, start: number, end: number, speaker: Speaker): Word[] {
  const parts = text.split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const span = Math.max(parts.length * MIN_WORD, end - start);
  const weights = parts.map((p) => 2 + p.replace(/[^\p{L}\p{N}]/gu, '').length + (/[.!?,;:]$/.test(p) ? 2 : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  const words: Word[] = [];
  let t = start;
  for (let i = 0; i < parts.length; i++) {
    const length = (weights[i] / total) * span;
    // A small breath after punctuation keeps the timing natural.
    const spoken = /[.!?,;:]$/.test(parts[i]) ? length * 0.78 : length * 0.94;
    words.push({ text: parts[i], start: t, end: t + spoken, speaker });
    t += length;
  }
  return words;
}

/** The plain form of a word for comparing: lower case, no punctuation around it. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^\p{L}\p{N}@$€£+]+|[^\p{L}\p{N}%]+$/gu, '');
}
