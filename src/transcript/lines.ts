import type { Line, Speaker, Word } from '../types';

export interface LineOptions {
  /** A pause longer than this (seconds) starts a new bubble for the same speaker. */
  maxGap?: number;
  /** Bubbles longer than this many characters are split, at a sentence end when there is one. */
  maxChars?: number;
}

/**
 * Turns a flat list of words into caption bubbles, in the order they are spoken.
 * Each speaker's words are grouped by pauses first, so talking over each other doesn't chop the bubbles up.
 */
export function toLines(words: Word[], options: LineOptions = {}): Line[] {
  const { maxGap = 0.8, maxChars = 84 } = options;
  const runs: Word[][] = [];
  for (const speaker of ['agent', 'caller'] as Speaker[]) {
    const own = words.filter((w) => w.speaker === speaker).sort((a, b) => a.start - b.start);
    let run: Word[] = [];
    for (const word of own) {
      const previous = run[run.length - 1];
      if (previous && word.start - previous.end > maxGap) {
        runs.push(run);
        run = [];
      }
      run.push(word);
    }
    if (run.length) runs.push(run);
  }
  runs.sort((a, b) => a[0].start - b[0].start || (a[0].speaker === 'agent' ? -1 : 1));

  const lines: Line[] = [];
  for (const run of runs) for (const part of splitLong(run, maxChars)) lines.push(lineOf(part));
  return lines;
}

/** Builds a line from its words. */
export function lineOf(words: Word[]): Line {
  return { speaker: words[0].speaker, words, start: words[0].start, end: words[words.length - 1].end };
}

/** The text of a line as one string. */
export function textOf(line: Line): string {
  return line.words.map((w) => w.text).join(' ');
}

function splitLong(run: Word[], maxChars: number): Word[][] {
  const parts: Word[][] = [];
  let current: Word[] = [];
  let chars = 0;
  // The last good place to break inside `current`: after a sentence end, or failing that a comma.
  let sentenceBreak = -1;
  let commaBreak = -1;
  for (const word of run) {
    const extra = word.text.length + (current.length ? 1 : 0);
    if (current.length && chars + extra > maxChars) {
      const at = sentenceBreak >= 0 ? sentenceBreak : commaBreak >= 2 ? commaBreak : current.length - 1;
      parts.push(current.slice(0, at + 1));
      current = current.slice(at + 1);
      chars = current.reduce((sum, w, i) => sum + w.text.length + (i ? 1 : 0), 0);
      sentenceBreak = -1;
      commaBreak = -1;
      for (let i = 0; i < current.length; i++) {
        if (/[.!?…]["')\]]?$/.test(current[i].text)) sentenceBreak = i;
        else if (/[,;:]$/.test(current[i].text)) commaBreak = i;
      }
    }
    current.push(word);
    chars += word.text.length + (current.length > 1 ? 1 : 0);
    if (/[.!?…]["')\]]?$/.test(word.text)) sentenceBreak = current.length - 1;
    else if (/[,;:]$/.test(word.text)) commaBreak = current.length - 1;
  }
  if (current.length) parts.push(current);
  return parts;
}

/** Swaps agent and caller on every word (for when the first guess was the wrong way round). */
export function swapSpeakers(words: Word[]): Word[] {
  return words.map((w) => ({ ...w, speaker: w.speaker === 'agent' ? 'caller' : 'agent' }));
}
