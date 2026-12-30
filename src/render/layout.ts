import type { Line, Word } from '../types';
import { clamp01, easeOut } from './scene';

/*
 * Where every caption bubble and every word goes. Text widths come from a `measure` function, so the same
 * code runs on a canvas in the browser and with a stand-in in tests.
 */

/** Width of a piece of text in the bubble font, in drawing units. */
export type Measure = (text: string) => number;

export interface BubbleStyle {
  /** The widest a bubble may be, padding included. */
  maxWidth: number;
  padX: number;
  padY: number;
  lineHeight: number;
  /** Space between bubbles of the same speaker. */
  gap: number;
  /** Extra space when the speaker changes, where the name goes. */
  turnGap: number;
}

export interface PlacedWord {
  word: Word;
  /** Left edge inside the bubble's text area. */
  x: number;
  row: number;
  width: number;
}

export interface Bubble {
  line: Line;
  index: number;
  words: PlacedWord[];
  rows: number;
  width: number;
  height: number;
  /** First bubble of a turn: the speaker's name goes over it. */
  opens: boolean;
  /** Room this bubble takes in the stack: its height plus the space above it. */
  block: number;
}

/** Breaks words into rows no wider than `width`. Returns the row of each word and the widest row. */
function wrap(widths: number[], space: number, width: number): { rows: number[]; count: number; widest: number } {
  const rows: number[] = [];
  let row = 0;
  let x = 0;
  let widest = 0;
  for (const w of widths) {
    if (x > 0 && x + w > width) {
      row++;
      x = 0;
    }
    rows.push(row);
    x += w;
    widest = Math.max(widest, Math.min(x, width));
    x += space;
  }
  return { rows, count: widths.length ? row + 1 : 0, widest };
}

export function layoutBubbles(lines: Line[], measure: Measure, style: BubbleStyle): Bubble[] {
  const space = measure(' ');
  const inner = style.maxWidth - style.padX * 2;
  return lines.map((line, index) => {
    const widths = line.words.map((w) => Math.min(inner, measure(w.text)));
    // Fewest rows first; then the narrowest width that keeps that many rows, so rows come out even
    // instead of one long row and one stray word.
    const loose = wrap(widths, space, inner);
    let low = Math.max(...widths, 0);
    let high = inner;
    for (let i = 0; i < 12 && high - low > 1; i++) {
      const middle = (low + high) / 2;
      if (wrap(widths, space, middle).count <= loose.count) high = middle;
      else low = middle;
    }
    const fitted = wrap(widths, space, high);
    const words: PlacedWord[] = [];
    let x = 0;
    let row = 0;
    line.words.forEach((word, i) => {
      if (fitted.rows[i] !== row) {
        row = fitted.rows[i];
        x = 0;
      }
      words.push({ word, x, row, width: widths[i] });
      x += widths[i] + space;
    });
    const opens = index === 0 || lines[index - 1].speaker !== line.speaker;
    const height = fitted.count * style.lineHeight + style.padY * 2;
    return {
      line,
      index,
      words,
      rows: fitted.count,
      width: Math.ceil(fitted.widest) + style.padX * 2,
      height,
      opens,
      block: height + (opens ? style.turnGap : style.gap),
    };
  });
}

export interface StackItem {
  bubble: Bubble;
  /** Top edge of the bubble. */
  top: number;
  /** 0 while it is arriving, 1 once it is in place. */
  enter: number;
  /** How visible it is, 0 to 1. */
  alpha: number;
  /** The newest bubble on screen. */
  current: boolean;
}

export interface StackTiming {
  /** A bubble starts to arrive this long before its first word. */
  lead: number;
  /** How long it takes to arrive. */
  rise: number;
}

/**
 * Where the bubbles are at one moment. Like a chat window: the first bubble starts at the top of the region
 * and the next ones go under it; once the region is full, each new bubble pushes the others up, and the one
 * that no longer fits fades away while the new one arrives. Everything follows from the time, so any frame
 * can be drawn on its own.
 */
export function stackAt(bubbles: Bubble[], time: number, region: { top: number; bottom: number }, timing: StackTiming = { lead: 0.18, rise: 0.36 }): StackItem[] {
  if (!bubbles.length) return [];
  // The first bubble is there from the first frame, so the video never opens on an empty screen.
  const enter = bubbles.map((b, i) => (i === 0 ? 1 : easeOut((time - (b.line.start - timing.lead)) / timing.rise)));
  let newest = 0;
  for (let i = 0; i < bubbles.length; i++) if (enter[i] > 0) newest = i;

  // While everything still fits, the stack hangs from the top of the region.
  const room = region.bottom - region.top;
  let filled = 0;
  for (let i = 0; i <= newest; i++) filled += bubbles[i].block * enter[i];
  const hang = Math.max(0, room - filled);

  const items: StackItem[] = [];
  let pushed = 0;
  let settled = 0;
  for (let i = newest; i >= 0; i--) {
    const bubble = bubbles[i];
    const top = region.bottom - hang - pushed - bubble.height + (i > 0 ? (1 - enter[i]) * 28 : 0);
    // Would this bubble still fit once the newest has fully arrived? And did it fit before that?
    const fitsNow = settled + bubble.block <= room;
    const fitBefore = settled - bubbles[newest].block + bubble.block <= room;
    const leaving = i === newest || fitsNow ? 1 : fitBefore ? 1 - enter[newest] : 0;
    const older = i < newest ? 1 - 0.3 * enter[i + 1] : 1;
    const alpha = enter[i] * older * leaving;
    if (alpha > 0.01) items.push({ bubble, top, enter: enter[i], alpha, current: i === newest });
    pushed += bubble.block * enter[i];
    settled += bubble.block;
    if (leaving === 0) break;
  }
  return items.reverse();
}

/** 0 before a word is spoken, 1 after, with a short fade between so words don't pop. */
export function spoken(word: Word, time: number): number {
  return clamp01((time - word.start) / 0.09 + 0.5);
}

/** The word being said at a moment: the last one that has started, until the next starts or a little after it ends. */
export function wordAt(line: Line, time: number): Word | null {
  let found: Word | null = null;
  for (const word of line.words) {
    if (word.start <= time) found = word;
    else break;
  }
  if (!found || time > found.end + 0.35) return null;
  return found;
}
