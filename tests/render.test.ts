import { describe, expect, it } from 'vitest';
import { envelope } from '../src/audio/pcm';
import { contrast, luminance, mix, parseColor, textOn } from '../src/render/kit';
import { layoutBubbles, spoken, stackAt, wordAt, type BubbleStyle } from '../src/render/layout';
import { MOUTHS, blinking, lookFor, mascotFrames, mouthFor } from '../src/render/mascot';
import { FORMATS, buildScene, clock, easeOut, lineAt, loudness, presence } from '../src/render/scene';
import { toLines } from '../src/transcript/lines';
import { spreadWords } from '../src/transcript/words';
import type { Line, Speaker } from '../src/types';

/** Every letter 10 wide: enough to test where rows break. */
const measure = (text: string) => text.length * 10;
const style: BubbleStyle = { maxWidth: 260, padX: 20, padY: 10, lineHeight: 30, gap: 8, turnGap: 24 };

function talk(...turns: [Speaker, string, number, number][]): Line[] {
  return toLines(turns.flatMap(([speaker, text, start, end]) => spreadWords(text, start, end, speaker)));
}

describe('bubbles', () => {
  const lines = talk(['agent', 'Thank you for calling us today.', 0, 2], ['caller', 'Hi there.', 3, 4], ['caller', 'Can I move my cleaning?', 5.5, 7], ['agent', 'Sure.', 8, 8.5]);
  const bubbles = layoutBubbles(lines, measure, style);

  it('keeps every row inside the bubble', () => {
    for (const bubble of bubbles) {
      expect(bubble.width).toBeLessThanOrEqual(style.maxWidth);
      for (const word of bubble.words) expect(word.x + word.width).toBeLessThanOrEqual(bubble.width - style.padX * 2 + 0.5);
      expect(bubble.height).toBe(bubble.rows * style.lineHeight + style.padY * 2);
    }
  });

  it('keeps the words in order, row by row', () => {
    const first = bubbles[0];
    expect(first.words.map((w) => w.word.text).join(' ')).toBe('Thank you for calling us today.');
    expect(first.rows).toBe(2);
    for (let i = 1; i < first.words.length; i++) {
      const a = first.words[i - 1];
      const b = first.words[i];
      expect(b.row === a.row ? b.x > a.x : b.row === a.row + 1 && b.x === 0).toBe(true);
    }
  });

  it('makes rows of even length instead of leaving one word alone', () => {
    // "Thank you for calling us today." fits in two rows; the break belongs near the middle, not after "us".
    const rows = [0, 1].map((row) => bubbles[0].words.filter((w) => w.row === row).map((w) => w.word.text).join(' '));
    expect(rows).toEqual(['Thank you for', 'calling us today.']);
  });

  it('shrinks to fit short text', () => {
    expect(bubbles[3].width).toBe(measure('Sure.') + style.padX * 2);
    expect(bubbles[3].rows).toBe(1);
  });

  it('marks the first bubble of each turn', () => {
    expect(bubbles.map((b) => b.opens)).toEqual([true, true, false, true]);
    expect(bubbles[1].block).toBe(bubbles[1].height + style.turnGap);
    expect(bubbles[2].block).toBe(bubbles[2].height + style.gap);
  });

  it('gives a word that is too long a row of its own', () => {
    const [long] = layoutBubbles(talk(['agent', 'a Supercalifragilisticexpialidocious b', 0, 2]), measure, style);
    expect(long.rows).toBe(3);
    expect(long.width).toBeLessThanOrEqual(style.maxWidth);
  });

  it('handles no lines', () => {
    expect(layoutBubbles([], measure, style)).toEqual([]);
    expect(stackAt([], 1, { top: 0, bottom: 100 })).toEqual([]);
  });
});

describe('the stack of bubbles', () => {
  const lines = talk(['agent', 'One one one.', 0.5, 1.5], ['caller', 'Two two two.', 3, 4], ['agent', 'Three three.', 6, 7], ['caller', 'Four four.', 9, 10], ['agent', 'Five five.', 12, 13]);
  const bubbles = layoutBubbles(lines, measure, style);
  const region = { top: 100, bottom: 320 };

  it('shows the first bubble from the very first frame, at the top', () => {
    const items = stackAt(bubbles, 0, region);
    expect(items.length).toBe(1);
    expect(items[0].alpha).toBe(1);
    expect(items[0].top).toBe(region.top + style.turnGap);
  });

  it('puts the next bubble under it', () => {
    const items = stackAt(bubbles, 5, region);
    expect(items.map((i) => i.bubble.index)).toEqual([0, 1]);
    expect(items[1].top).toBeGreaterThanOrEqual(items[0].top + bubbles[0].height);
    expect(items[1].current).toBe(true);
    expect(items[0].current).toBe(false);
  });

  it('never lets settled bubbles overlap or leave the region', () => {
    for (const time of [2, 5, 8, 11, 14, 20]) {
      const items = stackAt(bubbles, time, region);
      for (let i = 0; i < items.length; i++) {
        expect(items[i].top).toBeGreaterThanOrEqual(region.top - 0.001);
        expect(items[i].top + items[i].bubble.height).toBeLessThanOrEqual(region.bottom + 0.001);
        if (i > 0) expect(items[i].top).toBeGreaterThanOrEqual(items[i - 1].top + items[i - 1].bubble.height - 0.001);
      }
    }
  });

  it('keeps the newest bubble at the bottom once the region is full', () => {
    const items = stackAt(bubbles, 20, region);
    const last = items[items.length - 1];
    expect(last.bubble.index).toBe(4);
    expect(last.top + last.bubble.height).toBeCloseTo(region.bottom, 6);
    expect(items.length).toBeLessThan(5);
  });

  it('fades out the bubble that no longer fits while the new one arrives', () => {
    // Two bubbles fit (74 each in a region of 220); the third arrives around 6 s and pushes the first one out.
    const start = lines[2].start;
    const before = stackAt(bubbles, start - 0.5, region).find((i) => i.bubble.index === 0);
    const during = stackAt(bubbles, start - 0.05, region).find((i) => i.bubble.index === 0);
    const after = stackAt(bubbles, start + 1, region).find((i) => i.bubble.index === 0);
    expect(before?.alpha).toBeGreaterThan(0.6);
    expect(during!.alpha).toBeGreaterThan(0);
    expect(during!.alpha).toBeLessThan(before!.alpha);
    expect(after).toBeUndefined();
  });

  it('moves smoothly: a small step in time is a small step on screen', () => {
    for (let time = 0; time < 14; time += 0.01) {
      const a = stackAt(bubbles, time, region);
      const b = stackAt(bubbles, time + 0.01, region);
      for (const item of a) {
        const next = b.find((i) => i.bubble.index === item.bubble.index);
        if (next) expect(Math.abs(next.top - item.top)).toBeLessThan(12);
      }
    }
  });
});

describe('words in time', () => {
  const [line] = talk(['agent', 'I have Friday at two.', 10, 12]);
  it('knows which word is being said', () => {
    expect(wordAt(line, 9)).toBeNull();
    expect(wordAt(line, 10.01)?.text).toBe('I');
    expect(wordAt(line, line.words[2].start + 0.01)?.text).toBe('Friday');
    expect(wordAt(line, 11.99)?.text).toBe('two.');
    expect(wordAt(line, 14)).toBeNull();
  });
  it('lights a word up as it starts', () => {
    const word = line.words[2];
    expect(spoken(word, word.start - 1)).toBe(0);
    expect(spoken(word, word.start + 1)).toBe(1);
    expect(spoken(word, word.start)).toBeGreaterThan(0);
    expect(spoken(word, word.start)).toBeLessThan(1);
  });
});

describe('the face', () => {
  it('draws every state of the mascot', () => {
    const frames = mascotFrames(lookFor('Ava'));
    expect(frames.length).toBe(2);
    expect(frames[0].length).toBe(MOUTHS);
    for (const row of frames) for (const svg of row) {
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.includes('class="m-mouth"')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
    }
    // Four different mouths, and shut eyes differ from open ones.
    expect(new Set(frames[0]).size).toBe(MOUTHS);
    expect(frames[1][0]).not.toBe(frames[0][0]);
    expect(frames[1][0].includes('scale(1 .12)')).toBe(true);
  });

  it('gives the same name the same face', () => {
    expect(lookFor('Ava')).toEqual(lookFor(' ava '));
    expect(lookFor('')).toEqual(lookFor('agent'));
    expect(mascotFrames(lookFor('Ava'))[0][0]).toBe(mascotFrames(lookFor('Ava'))[0][0]);
  });

  it('opens the mouth wider for louder speech', () => {
    expect(mouthFor(0)).toBe(0);
    expect(mouthFor(0.3)).toBe(1);
    expect(mouthFor(0.55)).toBe(2);
    expect(mouthFor(1)).toBe(MOUTHS - 1);
  });

  it('blinks now and then, the same way every time', () => {
    let shut = 0;
    for (let t = 0; t < 43; t += 0.01) if (blinking(t)) shut++;
    // About 10 blinks of 0.13 s in 43 s.
    expect(shut).toBeGreaterThan(100);
    expect(shut).toBeLessThan(160);
    expect(blinking(2.61)).toBe(blinking(2.61));
  });
});

describe('scenes', () => {
  const lines = talk(['agent', 'Hello there.', 1, 2], ['caller', 'Hi.', 3, 3.5]);
  const loud = new Float32Array(16000 * 5);
  for (let i = 16000; i < 32000; i++) loud[i] = Math.sin(i / 5) * 0.5;
  const quiet = new Float32Array(16000 * 5);
  const clip = { lines, levels: { agent: envelope(loud, 16000), caller: envelope(quiet, 16000) }, jumps: [], duration: 5 };

  it('fills in what was not given', () => {
    const scene = buildScene(clip);
    expect(scene.format).toBe('vertical');
    expect([scene.width, scene.height]).toEqual([FORMATS.vertical.width, FORMATS.vertical.height]);
    expect(scene.talk).toBe(5);
    expect(scene.duration).toBeCloseTo(5 + scene.outro, 6);
    expect(scene.brand.callerName).toBe('Caller');
    expect(scene.watermark).toBe(true);
  });

  it('takes the chosen format, texts and colour', () => {
    const scene = buildScene(clip, { format: 'wide', outro: 0, watermark: false, brand: { name: '  Bright Smile  ', accent: '#00aa88', agentName: '', headline: 'x'.repeat(500) } });
    expect([scene.width, scene.height]).toEqual([1920, 1080]);
    expect(scene.duration).toBe(5);
    expect(scene.brand.name).toBe('Bright Smile');
    expect(scene.brand.accent).toBe('#00aa88');
    // An empty name falls back, and very long text is cut.
    expect(scene.brand.agentName).toBe('Agent');
    expect(scene.brand.headline.length).toBe(140);
    expect(scene.watermark).toBe(false);
  });

  it('reads loudness and who has the floor', () => {
    const scene = buildScene(clip);
    expect(loudness(scene, 'agent', 1.5)).toBeGreaterThan(0.8);
    expect(loudness(scene, 'agent', 4)).toBe(0);
    expect(loudness(scene, 'caller', 1.5)).toBe(0);
    expect(loudness(scene, 'agent', -1)).toBe(0);
    expect(presence(scene, 'agent', 1.5)).toBe(1);
    expect(presence(scene, 'agent', 0)).toBe(0);
    expect(presence(scene, 'caller', 3.2)).toBe(1);
    expect(presence(scene, 'agent', 3.2)).toBeLessThan(0.1);
    expect(lineAt(scene, 0)).toBe(-1);
    expect(lineAt(scene, 1.5)).toBe(0);
    expect(lineAt(scene, 4)).toBe(1);
  });

  it('formats the clock and eases', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(75.9)).toBe('1:15');
    expect(clock(-3)).toBe('0:00');
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(5)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });
});

describe('colours', () => {
  it('reads the usual ways of writing a colour', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseColor('#F0703A')).toEqual({ r: 240, g: 112, b: 58 });
    expect(parseColor('rgb(10, 20, 30)')).toEqual({ r: 10, g: 20, b: 30 });
    expect(parseColor('rgba(10 20 30 / 0.5)')).toEqual({ r: 10, g: 20, b: 30 });
    expect(parseColor('tomato')).toBeNull();
  });

  it('picks text that can be read on a colour', () => {
    const white = { r: 255, g: 255, b: 255 };
    const black = { r: 0, g: 0, b: 0 };
    expect(luminance(white)).toBeCloseTo(1, 5);
    expect(luminance(black)).toBe(0);
    expect(contrast(white, black)).toBeCloseTo(21, 5);
    expect(textOn({ r: 20, g: 20, b: 60 })).toEqual(white);
    expect(textOn({ r: 250, g: 220, b: 80 })).not.toEqual(white);
    // Whatever the brand colour, the text on it stays readable.
    for (const hex of ['#f0703a', '#0057ff', '#00c389', '#ffd400', '#111111', '#ffffff', '#8a2be2', '#ff2d55']) {
      const color = parseColor(hex)!;
      expect(contrast(color, textOn(color))).toBeGreaterThanOrEqual(4.5);
    }
    expect(mix(white, black, 0.5)).toEqual({ r: 128, g: 128, b: 128 });
  });
});
