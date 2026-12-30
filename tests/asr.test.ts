import { describe, expect, it } from 'vitest';
import { ASR_RATE, GAP, MAX_PIECE, fitToSpeech, inOrder, join, lengthOf, locate, pieces, progressOf, speechIn, wordsOf, type Piece } from '../src/asr/plan';
import type { Span, Word } from '../src/types';

const word = (text: string, start: number, end: number, speaker: Word['speaker'] = 'agent'): Word => ({ text, start, end, speaker });
const piece = (...parts: [number, number][]): Piece => ({ parts: parts.map(([start, end]) => ({ start, end })) });

describe('pieces', () => {
  it('returns nothing when nobody speaks', () => {
    expect(pieces([], 60)).toEqual([]);
    expect(pieces([{ start: 5, end: 5 }], 60)).toEqual([]);
  });

  it('puts the stretches of one speaker into one go, each with a little room around it', () => {
    const made = pieces([{ start: 1, end: 3 }, { start: 10, end: 12 }, { start: 40, end: 45 }], 60);
    expect(made).toHaveLength(1);
    expect(made[0].parts).toHaveLength(3);
    expect(made[0].parts[0].start).toBeCloseTo(0.85, 6);
    expect(made[0].parts[0].end).toBeCloseTo(3.15, 6);
    expect(made[0].parts[2].end).toBeCloseTo(45.15, 6);
    expect(speechIn(made[0])).toBeCloseTo(2.3 + 2.3 + 5.3, 6);
    expect(lengthOf(made[0])).toBeCloseTo(2.3 + 2.3 + 5.3 + 2 * GAP, 6);
  });

  it('never reaches outside the recording', () => {
    const made = pieces([{ start: 0.05, end: 2 }, { start: 58, end: 59.95 }], 60);
    expect(made[0].parts[0].start).toBe(0);
    expect(made[0].parts[1].end).toBe(60);
  });

  it('joins stretches whose room overlaps, in any order', () => {
    const made = pieces([{ start: 2.2, end: 3 }, { start: 1, end: 2 }], 60);
    expect(made).toHaveLength(1);
    expect(made[0].parts).toHaveLength(1);
    expect(made[0].parts[0].start).toBeCloseTo(0.85, 6);
    expect(made[0].parts[0].end).toBeCloseTo(3.15, 6);
  });

  it('starts a new go when the next stretch no longer fits', () => {
    const speech: Span[] = [];
    for (let i = 0; i < 12; i++) speech.push({ start: i * 10, end: i * 10 + 6 });
    const made = pieces(speech, 120);
    // 6.3 s each with a pause between: four fit in 28 s (26.1 s), five do not.
    expect(made.map((p) => p.parts.length)).toEqual([4, 4, 4]);
    for (const p of made) expect(lengthOf(p)).toBeLessThanOrEqual(MAX_PIECE);
    // Nothing lost, nothing twice, still in order.
    const all = made.flatMap((p) => p.parts);
    expect(all).toHaveLength(12);
    for (let i = 1; i < all.length; i++) expect(all[i].start).toBeGreaterThan(all[i - 1].end);
  });

  it('cuts a stretch that is too long on its own', () => {
    const made = pieces([{ start: 0, end: 70 }], 70);
    expect(made.map((p) => p.parts)).toEqual([[{ start: 0, end: 28 }], [{ start: 28, end: 56 }], [{ start: 56, end: 70 }]]);
  });

  it('cuts where it is quietest when told where that is', () => {
    const asked: [number, number][] = [];
    const made = pieces([{ start: 0, end: 40 }], 40, {
      quietest: (from, to) => {
        asked.push([from, to]);
        return 25;
      },
    });
    expect(asked[0]).toEqual([22, 28]);
    expect(made.map((p) => p.parts[0])).toEqual([{ start: 0, end: 25 }, { start: 25, end: 40 }]);
  });

  it('does not trust a silly place to cut', () => {
    const early = pieces([{ start: 0, end: 40 }], 40, { quietest: () => 1 });
    expect(early[0].parts[0].end).toBe(14);
    const late = pieces([{ start: 0, end: 40 }], 40, { quietest: () => 39 });
    expect(late[0].parts[0].end).toBe(28);
    for (const p of [...early, ...late]) expect(lengthOf(p)).toBeLessThanOrEqual(MAX_PIECE);
  });

  it('keeps every go within the limit it is given', () => {
    const speech: Span[] = [];
    let at = 0;
    for (let i = 0; i < 60; i++) {
      const size = 0.4 + ((i * 37) % 11);
      speech.push({ start: at, end: at + size });
      at += size + 0.5 + ((i * 13) % 4);
    }
    const made = pieces(speech, at, { max: 20 });
    for (const p of made) expect(lengthOf(p)).toBeLessThanOrEqual(20 + 1e-9);
    const heard = made.reduce((sum, p) => sum + speechIn(p), 0);
    expect(heard).toBeGreaterThan(speech.reduce((sum, s) => sum + (s.end - s.start), 0));
  });
});

describe('join', () => {
  it('puts the stretches back to back with silence between', () => {
    const rate = 1000;
    const samples = new Float32Array(10_000).fill(0.5);
    const sound = join(samples, piece([1, 2], [5, 6.5]), rate);
    expect(sound.length).toBe(1000 + Math.round(GAP * rate) + 1500);
    // Soft edges, full level inside, silence in the pause.
    expect(sound[0]).toBe(0);
    expect(sound[500]).toBeCloseTo(0.5, 6);
    expect(sound[999]).toBe(0);
    for (let i = 1000; i < 1000 + GAP * rate; i++) expect(sound[i]).toBe(0);
    expect(sound[1000 + GAP * rate + 700]).toBeCloseTo(0.5, 6);
    expect(sound[sound.length - 1]).toBe(0);
    // The recording itself is left alone.
    expect(samples[1000]).toBe(0.5);
  });

  it('takes the right samples', () => {
    const rate = 100;
    const samples = Float32Array.from({ length: 1000 }, (_, i) => i);
    const sound = join(samples, piece([2, 3]), rate);
    expect(sound.length).toBe(100);
    expect(sound[50]).toBe(250);
  });

  it('copes with stretches past the end of the sound', () => {
    const sound = join(new Float32Array(ASR_RATE), piece([0.5, 3]));
    expect(sound.length).toBe(ASR_RATE / 2);
    expect(join(new Float32Array(100), piece([5, 6])).length).toBe(0);
  });
});

describe('locate', () => {
  const p = piece([10, 12], [20, 23]);

  it('moves a moment inside a stretch to where that stretch was', () => {
    expect(locate(p, 0.5)).toEqual({ part: 0, time: 10.5 });
    const second = locate(p, 2 + GAP + 1);
    expect(second.part).toBe(1);
    expect(second.time).toBeCloseTo(21, 6);
  });

  it('gives a moment in a pause to the stretch after it for a start, before it for an end', () => {
    expect(locate(p, 2.1, 'start')).toEqual({ part: 1, time: 20 });
    expect(locate(p, 2.1, 'end')).toEqual({ part: 0, time: 12 });
  });

  it('holds a moment past the end at the end', () => {
    expect(locate(p, 99)).toEqual({ part: 1, time: 23 });
    expect(locate(p, 99, 'end')).toEqual({ part: 1, time: 23 });
  });
});

describe('wordsOf', () => {
  const p = piece([10, 12], [20, 23]);

  it('moves the words to recording time', () => {
    const words = wordsOf(
      [
        { text: ' Hello', timestamp: [0.2, 0.6] },
        { text: ' there.', timestamp: [0.6, 1.1] },
        { text: ' Two', timestamp: [2.5, 2.9] },
        { text: " o'clock", timestamp: [2.9, 3.6] },
      ],
      p,
      'caller',
    );
    expect(words.map((w) => w.text)).toEqual(['Hello', 'there.', 'Two', "o'clock"]);
    expect(words.map((w) => w.speaker)).toEqual(['caller', 'caller', 'caller', 'caller']);
    expect(words[0].start).toBeCloseTo(10.2, 6);
    expect(words[1].end).toBeCloseTo(11.1, 6);
    expect(words[2].start).toBeCloseTo(20.2, 6);
    expect(words[3].end).toBeCloseTo(21.3, 6);
  });

  it('ends a word where its own stretch ends, even if the model let it run on', () => {
    const words = wordsOf([{ text: ' schedule.', timestamp: [1.5, 2.8] }, { text: ' I', timestamp: [2.8, 3] }], p, 'agent');
    expect(words[0].start).toBeCloseTo(11.5, 6);
    expect(words[0].end).toBeCloseTo(12, 6);
    expect(words[1].start).toBeCloseTo(20.5, 6);
  });

  it('starts a word that begins in the pause at the next stretch', () => {
    const words = wordsOf([{ text: ' Done.', timestamp: [2.1, 2.7] }], p, 'agent');
    expect(words[0].start).toBeCloseTo(20, 6);
    expect(words[0].end).toBeCloseTo(20.4, 6);
  });

  it('makes one word of a number said with pauses and returned in halves', () => {
    const number = piece([31.86, 33.26], [33.37, 34.73], [34.78, 36.31]);
    const words = wordsOf(
      [
        { text: " It's", timestamp: [0.2, 0.44] },
        { text: ' 415', timestamp: [0.44, 1.3] },
        { text: '-555', timestamp: [1.9, 2.9] },
        { text: '-0142.', timestamp: [3.5, 4.6] },
      ],
      number,
      'caller',
    );
    expect(words.map((w) => w.text)).toEqual(["It's", '415-555-0142.']);
    expect(words[1].start).toBeCloseTo(32.3, 6);
    // The third stretch starts 3.36 s into the piece (1.4 + 0.3 + 1.36 + 0.3), so 4.6 s is 1.24 s into it.
    expect(words[1].end).toBeCloseTo(34.78 + 1.24, 2);
  });

  it('does not let a time that sits in a pause run to the end of the next stretch', () => {
    const words = wordsOf([{ text: ' Hm', timestamp: [2.05, 2.2] }], p, 'agent');
    expect(words[0].start).toBeCloseTo(20, 6);
    expect(words[0].end).toBeLessThan(21);
  });

  it('gives every word some time and keeps them in order', () => {
    const words = wordsOf(
      [
        { text: ' a', timestamp: [1.99, 1.99] },
        { text: ' b', timestamp: [1.99, null] },
        { text: ' c', timestamp: [9, 12] },
      ],
      p,
      'agent',
    );
    expect(words).toHaveLength(3);
    for (const w of words) expect(w.end).toBeGreaterThan(w.start);
    for (let i = 1; i < words.length; i++) expect(words[i].start).toBeGreaterThanOrEqual(words[i - 1].start);
    for (const w of words) {
      expect(w.start).toBeGreaterThanOrEqual(10);
      expect(w.start).toBeLessThanOrEqual(23);
    }
  });

  it('returns nothing for nothing', () => {
    expect(wordsOf([], p, 'agent')).toEqual([]);
    expect(wordsOf([{ text: ' Hi', timestamp: [0, 1] }], { parts: [] }, 'agent')).toEqual([]);
  });
});

describe('fitToSpeech', () => {
  const speech: Span[] = [
    { start: 1, end: 3 },
    { start: 8, end: 9 },
  ];

  it('leaves words inside the speech alone', () => {
    const words = [word('Hello', 1.2, 1.6), word('there', 1.6, 2.95)];
    expect(fitToSpeech(words, speech)).toEqual(words);
  });

  it('lets the last word before a pause last until the pause', () => {
    const fitted = fitToSpeech([word('Of', 1.1, 1.3), word('course,', 1.3, 2.5), word('Daniel.', 8.1, 8.4)], speech);
    expect(fitted[0].end).toBe(1.3);
    expect(fitted[1].end).toBeCloseTo(2.95, 6);
    expect(fitted[2].end).toBeCloseTo(8.95, 6);
    // So much speech left that words must be missing: the word is not stretched over them.
    const [alone] = fitToSpeech([word('Hello', 1.2, 1.6)], speech);
    expect(alone.end).toBe(1.6);
  });

  it('pulls back an end that runs into the silence', () => {
    const [fitted] = fitToSpeech([word('today?', 2.6, 5.4)], speech);
    expect(fitted.start).toBe(2.6);
    expect(fitted.end).toBe(3);
  });

  it('moves a word that starts a little early or late into the speech', () => {
    const [early] = fitToSpeech([word('Hi', 7.8, 8.2)], speech);
    expect(early.start).toBe(8);
    expect(early.end).toBeCloseTo(8.95, 6);
    const [late] = fitToSpeech([word('you!', 3.2, 3.5)], speech);
    expect(late.start).toBeCloseTo(2.94, 6);
    expect(late.end).toBeCloseTo(3, 6);
    const [inside] = fitToSpeech([word('Hi', 7.8, 8.2), word('there', 8.2, 8.95)], speech);
    expect(inside.end).toBe(8.2);
  });

  it('lets a word put together from halves run across a pause, but not past the speech', () => {
    const [number] = fitToSpeech([word('415-555-0142.', 1.5, 8.6)], speech);
    expect(number.start).toBe(1.5);
    expect(number.end).toBeCloseTo(8.95, 6);
    const [followed] = fitToSpeech([word('415-555-0142.', 1.5, 8.6), word('Thanks', 8.6, 8.95)], speech);
    expect(followed.end).toBe(8.6);
    const [long] = fitToSpeech([word('415-555-0142.', 1.5, 20)], speech);
    expect(long.end).toBe(9);
  });

  it('drops words where nobody speaks', () => {
    const kept = fitToSpeech([word('Hello', 1.2, 1.6), word('Thanks', 5, 5.4), word('for', 5.4, 5.6), word('Bye', 8.3, 8.8)], speech);
    expect(kept.map((w) => w.text)).toEqual(['Hello', 'Bye']);
  });

  it('drops everything when there is no speech at all', () => {
    expect(fitToSpeech([word('Hello', 1, 2)], [])).toEqual([]);
  });

  it('always leaves a word long enough to read', () => {
    for (const w of fitToSpeech([word('a', 2.99, 2.99), word('b', 8.99, 12)], speech)) expect(w.end - w.start).toBeGreaterThanOrEqual(0.06 - 1e-9);
  });
});

describe('inOrder and progressOf', () => {
  it('puts both speakers in the order they spoke', () => {
    const agent = [word('Hello', 0, 1), word('Sure', 5, 6)];
    const caller = [word('Hi', 2, 3, 'caller'), word('Bye', 7, 8, 'caller')];
    expect(inOrder(agent, caller).map((w) => w.text)).toEqual(['Hello', 'Hi', 'Sure', 'Bye']);
    expect(inOrder()).toEqual([]);
  });

  it('counts progress in seconds of speech', () => {
    const all = [piece([0, 10]), piece([20, 25], [30, 35])];
    expect(progressOf([], all)).toBe(0);
    expect(progressOf([all[0]], all)).toBeCloseTo(0.5, 6);
    expect(progressOf(all, all)).toBe(1);
    expect(progressOf([], [])).toBe(1);
  });
});
