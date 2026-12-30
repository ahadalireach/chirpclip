import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inspectChannels } from '../src/audio/channels';
import { durationOf } from '../src/audio/pcm';
import { mergeSpans } from '../src/audio/silence';
import { decodeWav } from '../src/audio/wav';
import { PAUSES, cutPcm, jumps, mapSpans, mapTime, mapWords, planCut, sourceTime } from '../src/clip/timeline';
import type { Pcm, Word } from '../src/types';

const speech = [
  { start: 1, end: 3 },
  { start: 6, end: 8 },
];

describe('planning a cut', () => {
  it('keeps everything when pauses are not shortened', () => {
    const cut = planCut(speech, 10, { trimSilence: false });
    expect(cut.pieces).toEqual([{ start: 0, end: 10, at: 0 }]);
    expect(cut.duration).toBe(10);
  });

  it('keeps only the chosen stretch', () => {
    const cut = planCut(speech, 10, { trimSilence: false, from: 2, to: 7 });
    expect(cut.pieces).toEqual([{ start: 2, end: 7, at: 0 }]);
    expect(cut.duration).toBe(5);
  });

  it('shortens a long pause and the quiet at both ends', () => {
    const cut = planCut(speech, 10, { maxPause: 0.7, keepPause: 0.45, lead: 0.25, tail: 0.45 });
    expect(cut.pieces.length).toBe(2);
    expect(cut.pieces[0].start).toBeCloseTo(0.75, 6);
    expect(cut.pieces[0].end).toBeCloseTo(3.225, 6);
    expect(cut.pieces[1].start).toBeCloseTo(5.775, 6);
    expect(cut.pieces[1].end).toBeCloseTo(8.45, 6);
    expect(cut.pieces[1].at).toBeCloseTo(2.475, 6);
    expect(cut.duration).toBeCloseTo(5.15, 6);
  });

  it('by default only shortens waits that feel like dead air', () => {
    // A 1.2 s answer time stays as recorded; a 4 s lookup is cut to 0.9 s.
    const cut = planCut([{ start: 0.2, end: 2 }, { start: 3.2, end: 5 }, { start: 9, end: 10 }], 10.2);
    expect(cut.pieces.length).toBe(2);
    expect(cut.pieces[0].start).toBeCloseTo(0, 6);
    expect(cut.pieces[0].end).toBeCloseTo(5.45, 6);
    expect(cut.pieces[1].start).toBeCloseTo(8.55, 6);
    expect(cut.duration).toBeCloseTo(10.2 - 3.1, 6);
    expect(jumps(cut)).toEqual([{ at: cut.pieces[1].at, removed: expect.closeTo(3.1, 6) }]);
  });

  it('can tighten every gap when asked to', () => {
    const speech = [{ start: 0.2, end: 2 }, { start: 3.2, end: 5 }];
    expect(planCut(speech, 5.2).pieces.length).toBe(1);
    const tight = planCut(speech, 5.2, PAUSES.tight);
    expect(tight.pieces.length).toBe(2);
    expect(jumps(tight)[0].removed).toBeCloseTo(1.2 - 0.45, 6);
    expect(jumps(planCut(speech, 5.2, { trimSilence: false }))).toEqual([]);
  });

  it('leaves short pauses as they are', () => {
    const cut = planCut([{ start: 1, end: 3 }, { start: 3.5, end: 5 }], 6);
    expect(cut.pieces.length).toBe(1);
    expect(cut.pieces[0].start).toBeCloseTo(0.75, 6);
    expect(cut.pieces[0].end).toBeCloseTo(5.45, 6);
  });

  it('never keeps more quiet than there is', () => {
    const cut = planCut([{ start: 0.1, end: 2 }], 2.1);
    expect(cut.pieces[0].start).toBeCloseTo(0, 6);
    expect(cut.pieces[0].end).toBeCloseTo(2.1, 6);
  });

  it('falls back to the whole stretch when no speech was found', () => {
    expect(planCut([], 4).pieces).toEqual([{ start: 0, end: 4, at: 0 }]);
  });

  it('gives an empty cut for an empty stretch', () => {
    expect(planCut(speech, 10, { from: 5, to: 5 })).toEqual({ pieces: [], duration: 0 });
    expect(planCut(speech, 0)).toEqual({ pieces: [], duration: 0 });
  });

  it('clamps a stretch that reaches outside the recording', () => {
    const cut = planCut(speech, 10, { trimSilence: false, from: -3, to: 99 });
    expect(cut.pieces).toEqual([{ start: 0, end: 10, at: 0 }]);
  });
});

describe('moving things through a cut', () => {
  const cut = planCut(speech, 10, PAUSES.tight);

  it('maps moments both ways', () => {
    expect(mapTime(cut, 2)).toBeCloseTo(1.25, 6);
    expect(mapTime(cut, 4.5)).toBeNull();
    expect(mapTime(cut, 7)).toBeCloseTo(2.475 + (7 - 5.775), 6);
    expect(sourceTime(cut, 1.25)).toBeCloseTo(2, 6);
    expect(sourceTime(cut, 3.7)).toBeCloseTo(7, 6);
    expect(sourceTime(cut, 999)).toBeCloseTo(8.45, 6);
  });

  it('keeps the words that are in the clip and gives them clip times', () => {
    const words: Word[] = [
      { text: 'kept', start: 1.2, end: 1.6, speaker: 'agent' },
      { text: 'cut', start: 4.2, end: 4.6, speaker: 'agent' },
      { text: 'later', start: 6.5, end: 7, speaker: 'caller', bleep: true },
    ];
    const mapped = mapWords(cut, words);
    expect(mapped.map((w) => w.text)).toEqual(['kept', 'later']);
    expect(mapped[0].start).toBeCloseTo(0.45, 6);
    expect(mapped[0].end).toBeCloseTo(0.85, 6);
    expect(mapped[1].start).toBeCloseTo(2.475 + 0.725, 6);
    expect(mapped[1].bleep).toBe(true);
    // The original list is left as it was.
    expect(words[0].start).toBe(1.2);
  });

  it('clamps a word that sticks out over a cut', () => {
    const mapped = mapWords(cut, [{ text: 'edge', start: 3.0, end: 3.4, speaker: 'agent' }]);
    expect(mapped.length).toBe(1);
    expect(mapped[0].end).toBeLessThanOrEqual(cut.pieces[0].at + (cut.pieces[0].end - cut.pieces[0].start) + 1e-9);
  });

  it('moves spans into clip time and drops what was cut', () => {
    const spans = mapSpans(cut, [{ start: 2.8, end: 3.1 }, { start: 4, end: 5 }, { start: 3.1, end: 6 }]);
    expect(spans.length).toBe(1);
    expect(spans[0].start).toBeCloseTo(mapTime(cut, 2.8)!, 6);
    // 3.1 to 6 reaches across the cut, so it covers the end of the first piece and the start of the second.
    expect(spans[0].end).toBeCloseTo(mapTime(cut, 6)!, 6);
  });

  it('cuts the sound to the same length, sample for sample', () => {
    const rate = 1000;
    const source = new Float32Array(10 * rate);
    for (let i = 0; i < source.length; i++) source[i] = i / source.length;
    const pcm: Pcm = { sampleRate: rate, channels: [source, source] };
    const out = cutPcm(pcm, cut);
    expect(out.channels.length).toBe(2);
    expect(out.channels[0].length).toBe(Math.round(cut.duration * rate));
    expect(durationOf(out)).toBeCloseTo(cut.duration, 3);
    // A sample well inside the first piece is the source sample at the mapped moment.
    expect(out.channels[0][1250]).toBeCloseTo(source[2000], 6);
    expect(out.channels[1][3700]).toBeCloseTo(source[7000], 6);
    // Joins fade to nothing, so there is no click.
    expect(Math.abs(out.channels[0][0])).toBeLessThan(source[750]);
  });

  it('copies the sound untouched when there is only one piece', () => {
    const rate = 1000;
    const source = new Float32Array(2 * rate).fill(0.5);
    const out = cutPcm({ sampleRate: rate, channels: [source] }, planCut([], 2));
    expect(out.channels[0][0]).toBe(0.5);
    expect(out.channels[0][1999]).toBe(0.5);
  });
});

const fixture = new URL('../fixtures/demo-call-stereo.wav', import.meta.url);

describe.skipIf(!existsSync(fixture))('the demo call', () => {
  it('loses its long pause but none of its speech', () => {
    const pcm = decodeWav(readFileSync(fixture));
    const truth = JSON.parse(readFileSync(new URL('../fixtures/demo-call.truth.json', import.meta.url), 'utf8')) as { duration: number; lines: { start: number; end: number }[] };
    const everyone = mergeSpans(inspectChannels(pcm).speech.flat());
    const cut = planCut(everyone, durationOf(pcm));
    // The script has one 2.6 s wait; all but 0.9 s of it goes, plus a little quiet at the ends. Answer times stay.
    expect(cut.pieces.length).toBe(2);
    expect(cut.duration).toBeLessThan(truth.duration - 1.5);
    expect(cut.duration).toBeGreaterThan(truth.duration - 2.6);
    // Tightening every gap takes out a lot more.
    expect(planCut(everyone, durationOf(pcm), PAUSES.tight).duration).toBeLessThan(cut.duration - 1.5);
    // The middle of every line is still there.
    for (const line of truth.lines) expect(mapTime(cut, (line.start + line.end) / 2)).not.toBeNull();
    expect(durationOf(cutPcm(pcm, cut))).toBeCloseTo(cut.duration, 2);
  });
});
