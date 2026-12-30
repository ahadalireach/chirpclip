import { describe, expect, it } from 'vitest';
import { lineOf, swapSpeakers, textOf, toLines } from '../src/transcript/lines';
import { fromChunks, plain, spreadWords } from '../src/transcript/words';
import type { Speaker, Word } from '../src/types';

const say = (speaker: Speaker, text: string, start: number, end: number): Word[] => spreadWords(text, start, end, speaker);

describe('words', () => {
  it('spreads a sentence over its time, in order', () => {
    const words = say('agent', 'Thank you for calling. How can I help?', 2, 6);
    expect(words.map((w) => w.text)).toEqual(['Thank', 'you', 'for', 'calling.', 'How', 'can', 'I', 'help?']);
    expect(words[0].start).toBe(2);
    expect(words[words.length - 1].end).toBeLessThanOrEqual(6);
    for (let i = 1; i < words.length; i++) expect(words[i].start).toBeGreaterThanOrEqual(words[i - 1].end);
    // Longer words get more time.
    const calling = words[3].end - words[3].start;
    const i = words[6].end - words[6].start;
    expect(calling).toBeGreaterThan(i);
    expect(words.every((w) => w.speaker === 'agent')).toBe(true);
  });

  it('puts back together a word the speech model cut in two', () => {
    const words = fromChunks(
      [
        { text: ' 2', timestamp: [1, 1.2] },
        { text: ' o', timestamp: [1.2, 1.3] },
        { text: "'clock.", timestamp: [1.3, 1.7] },
        { text: ' 415', timestamp: [2, 2.4] },
        { text: '-55', timestamp: [2.4, 3] },
        { text: '-0142.', timestamp: [3, 4] },
        { text: " 'Quoted", timestamp: [5, 5.4] },
        { text: ' - ', timestamp: [5.4, 5.5] },
        { text: ' well-known', timestamp: [5.5, 6] },
      ],
      'caller',
    );
    expect(words.map((w) => w.text)).toEqual(['2', "o'clock.", '415-55-0142.', "'Quoted", 'well-known']);
    expect(words[1].start).toBeCloseTo(1.2, 6);
    expect(words[1].end).toBeCloseTo(1.7, 6);
    expect(words[2].start).toBeCloseTo(2, 6);
    expect(words[2].end).toBeCloseTo(4, 6);
  });

  it('returns nothing for empty text', () => {
    expect(spreadWords('   ', 0, 1, 'caller')).toEqual([]);
  });

  it('cleans what a speech model returns', () => {
    const words = fromChunks(
      [
        { text: ' Hello', timestamp: [0.2, 0.5] },
        { text: ' ', timestamp: [0.5, 0.5] },
        { text: ' there', timestamp: [0.5, 0.8] },
        { text: ',', timestamp: [0.8, 0.8] },
        { text: ' Daniel', timestamp: [0.9, null] },
      ],
      'caller',
      10,
    );
    expect(words.map((w) => w.text)).toEqual(['Hello', 'there,', 'Daniel']);
    expect(words[0].start).toBeCloseTo(10.2, 6);
    expect(words[0].end).toBeCloseTo(10.5, 6);
    // A missing end time is estimated, never left open.
    expect(words[2].end).toBeGreaterThan(words[2].start);
    expect(words.every((w) => w.speaker === 'caller')).toBe(true);
  });

  it('repairs times that run backwards or past the end', () => {
    const words = fromChunks(
      [
        { text: 'one', timestamp: [1.0, 1.2] },
        { text: 'two', timestamp: [0.4, 0.3] },
        { text: 'three', timestamp: [9.9, 12] },
      ],
      'agent',
      0,
      10,
    );
    expect(words[1].start).toBeGreaterThanOrEqual(words[0].start);
    expect(words[1].end).toBeGreaterThan(words[1].start);
    expect(words[2].end).toBeLessThanOrEqual(10);
    expect(words[2].end).toBeGreaterThan(words[2].start);
  });

  it('does not let one wild time drag the rest along', () => {
    const words = fromChunks(
      [
        { text: 'I', timestamp: [1.0, 1.1] },
        { text: 'have', timestamp: [1.1, 1.3] },
        { text: 'Friday', timestamp: [27.5, 27.9] },
        { text: 'at', timestamp: [1.8, 1.9] },
        { text: 'two', timestamp: [1.9, 2.2] },
      ],
      'agent',
      0,
      30,
    );
    // "Friday" is put back between its neighbours; the words after it keep their own times.
    expect(words[2].start).toBeGreaterThan(1.1);
    expect(words[2].start).toBeLessThan(1.8);
    expect(words[3].start).toBeCloseTo(1.8, 6);
    expect(words[4].start).toBeCloseTo(1.9, 6);
    for (let i = 1; i < words.length; i++) expect(words[i].start).toBeGreaterThanOrEqual(words[i - 1].start);
    for (const word of words) expect(word.end).toBeGreaterThan(word.start);
  });

  it('copes with no times at all', () => {
    const none = Number.NaN;
    const words = fromChunks([{ text: 'hello', timestamp: [none, none] }, { text: 'there', timestamp: [none, null] }], 'caller', 5);
    expect(words[0].start).toBe(5);
    expect(words[1].start).toBeGreaterThan(5);
    expect(words[1].end).toBeGreaterThan(words[1].start);
  });

  it('keeps a word from running into the next one', () => {
    const words = fromChunks([{ text: 'one', timestamp: [0, 3] }, { text: 'two', timestamp: [1, 1.4] }], 'agent');
    expect(words[0].end).toBeCloseTo(1, 6);
    expect(fromChunks([], 'agent')).toEqual([]);
    expect(fromChunks([{ text: '...', timestamp: [0, 1] }], 'agent')).toEqual([]);
  });

  it('makes a plain form for comparing', () => {
    expect(plain('Friday?')).toBe('friday');
    expect(plain('“Hello,”')).toBe('hello');
    expect(plain("Daniel's")).toBe("daniel's");
    expect(plain('I’m')).toBe("i'm");
    expect(plain('$1,250.')).toBe('$1,250');
    expect(plain('50%')).toBe('50%');
    expect(plain('415-555-0142.')).toBe('415-555-0142');
  });
});

describe('lines', () => {
  it('makes one bubble per turn, in spoken order', () => {
    const words = [...say('caller', 'Can I move my cleaning?', 5, 7), ...say('agent', 'Thank you for calling.', 1, 3), ...say('agent', 'Of course.', 8, 9)];
    const lines = toLines(words);
    expect(lines.map((l) => l.speaker)).toEqual(['agent', 'caller', 'agent']);
    expect(lines.map(textOf)).toEqual(['Thank you for calling.', 'Can I move my cleaning?', 'Of course.']);
    expect(lines[0].start).toBe(1);
    expect(lines[0].end).toBeLessThanOrEqual(3);
  });

  it('starts a new bubble after a long pause by the same speaker', () => {
    const lines = toLines([...say('agent', 'One moment.', 1, 2), ...say('agent', 'I have Friday.', 5, 6)]);
    expect(lines.length).toBe(2);
    expect(toLines([...say('agent', 'One moment.', 1, 2), ...say('agent', 'I have Friday.', 2.3, 3)]).length).toBe(1);
  });

  it('splits a long turn at a sentence end', () => {
    const text = 'Thank you for calling Bright Smile Dental. This is Ava. How can I help you today? We are open until five.';
    const lines = toLines(say('agent', text, 0, 10), { maxChars: 60 });
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(textOf(line).length).toBeLessThanOrEqual(60);
    // Every bubble but the last ends where a sentence ends.
    for (const line of lines.slice(0, -1)) expect(/[.?!]$/.test(textOf(line))).toBe(true);
    expect(lines.map(textOf).join(' ')).toBe(text);
  });

  it('splits at the limit when there is no punctuation', () => {
    const text = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
    const lines = toLines(say('caller', text, 0, 20), { maxChars: 50 });
    expect(lines.length).toBeGreaterThan(4);
    for (const line of lines) expect(textOf(line).length).toBeLessThanOrEqual(50);
    expect(lines.map(textOf).join(' ')).toBe(text);
  });

  it('keeps bubbles whole when people talk over each other', () => {
    const lines = toLines([...say('agent', 'I have Friday at ten thirty or two.', 10, 14), ...say('caller', 'Yes.', 12, 12.4)]);
    expect(lines.length).toBe(2);
    expect(lines[0].speaker).toBe('agent');
    expect(lines[0].words.length).toBe(8);
    expect(lines[1].speaker).toBe('caller');
  });

  it('handles a single word longer than the limit', () => {
    const lines = toLines(say('agent', 'Supercalifragilisticexpialidocious yes', 0, 2), { maxChars: 10 });
    expect(lines.map(textOf)).toEqual(['Supercalifragilisticexpialidocious', 'yes']);
  });

  it('returns nothing for no words', () => {
    expect(toLines([])).toEqual([]);
  });

  it('swaps the two sides', () => {
    const swapped = swapSpeakers(say('agent', 'Hi there', 0, 1));
    expect(swapped.every((w) => w.speaker === 'caller')).toBe(true);
    expect(lineOf(swapped).speaker).toBe('caller');
  });
});
