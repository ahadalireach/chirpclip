import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clipFrom, cutClip, DEFAULT_SETTINGS, editLine, flipLine, hiddenCount, linesOf, makeClip, mixFor, nameFrom, openRecording, rangeOver, sceneFor, swapSides, toggleWord, withWords } from '../src/app/project';
import { toMono } from '../src/audio/pcm';
import { decodeWav } from '../src/audio/wav';
import { textOf } from '../src/transcript/lines';
import type { Pcm, Speaker, Word } from '../src/types';

const wav = 'fixtures/demo-call-stereo.wav';
const have = existsSync(wav);
const stereo: Pcm = have ? decodeWav(readFileSync(wav)) : { sampleRate: 16000, channels: [new Float32Array(16000), new Float32Array(16000)] };
const truth = (have ? JSON.parse(readFileSync('fixtures/demo-call.truth.json', 'utf8')) : { words: [] }) as { words: Word[] };
const plainWords = () => truth.words.map((w) => ({ text: w.text, start: w.start, end: w.end, speaker: w.speaker }));
const open = () => withWords(openRecording(stereo, 'D:\\calls\\bright-smile_call 01.wav'), plainWords());

describe('file names', () => {
  it('turns a file name into a readable name', () => {
    expect(nameFrom('D:\\calls\\bright-smile_call 01.mp3')).toBe('bright smile call 01');
    expect(nameFrom('/tmp/demo.final.wav')).toBe('demo.final');
    expect(nameFrom('.mp3')).toBe('call');
  });
});

describe.skipIf(!have)('a recording in the app', () => {
  it('is recognised and gets its private words marked', () => {
    const project = open();
    expect(project.name).toBe('bright smile call 01');
    expect(project.kind).toBe('split');
    expect(project.agentChannel).toBe(0);
    expect(project.duration).toBeCloseTo(49.475, 2);
    expect(project.sureOfSpeakers).toBe(true);
    expect(project.words.filter((w) => w.bleep).map((w) => w.text)).toEqual(['Daniel', 'Brooks.', 'Daniel.', 'four', 'one', 'five,', 'five', 'five', 'five,', 'zero', 'one', 'four', 'two.']);
    expect(hiddenCount(project)).toEqual({ hidden: 13, found: 13 });
  });

  it('tells the speakers apart by voice when everyone is on one channel', () => {
    const mono: Pcm = { sampleRate: stereo.sampleRate, channels: [toMono(stereo)] };
    const blank = openRecording(mono, 'call.mp3');
    expect(blank.kind).toBe('mixed');
    const project = withWords(blank, plainWords().map((w) => ({ ...w, speaker: 'agent' as Speaker })));
    expect(project.sureOfSpeakers).toBe(true);
    expect(project.words.map((w) => w.speaker)).toEqual(truth.words.map((w) => w.speaker));
    expect(hiddenCount(project).hidden).toBe(13);
    // And the whole chain still gives a clip with three tones.
    const { clip, scene } = makeClip(project, DEFAULT_SETTINGS);
    expect(clip.bleeps.length).toBe(3);
    expect(scene.lines.length).toBeGreaterThan(8);
  });

  it('lists the caption lines with the place of every word', () => {
    const project = open();
    const lines = linesOf(project);
    expect(textOf(lines[0].line)).toBe('Thank you for calling Bright Smile Dental.');
    expect(lines[0].indexes).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(lines.flatMap((l) => l.indexes)).toEqual(project.words.map((_, i) => i));
  });

  it('hides and shows a word by hand, and the choice sticks', () => {
    let project = open();
    const friday = project.words.findIndex((w) => w.text === 'Friday?');
    const daniel = project.words.findIndex((w) => w.text === 'Daniel');
    project = toggleWord(project, friday);
    expect(project.words[friday]).toMatchObject({ bleep: true, reason: 'manual', touched: true });
    project = toggleWord(project, daniel);
    expect(project.words[daniel].bleep).toBe(false);
    expect(project.words[daniel].reason).toBeUndefined();
    expect(hiddenCount(project)).toEqual({ hidden: 13, found: 12 });
    // Another change runs the rules again: both choices are still there.
    project = swapSides(swapSides(project));
    expect(project.words[friday].bleep).toBe(true);
    expect(project.words[daniel].bleep).toBe(false);
    expect(toggleWord(project, 999)).toBe(project);
  });

  it('fixes a line of text, keeping the times when the word count stays the same', () => {
    const project = open();
    const line = linesOf(project)[0];
    const fixed = editLine(project, line.indexes, 'Thanks you for calling Bright Smiles Dental.');
    expect(fixed.words.length).toBe(project.words.length);
    expect(fixed.words[0]).toMatchObject({ text: 'Thanks', start: project.words[0].start, end: project.words[0].end });
    expect(fixed.words[5].text).toBe('Smiles');
    expect(fixed.words[1]).toEqual(project.words[1]);
    expect(editLine(project, line.indexes, '  Thank you   for calling Bright Smile Dental. ')).toBe(project);
  });

  it('spreads the words over the line when their number changes, and checks privacy again', () => {
    const project = open();
    const line = linesOf(project)[0];
    const fixed = editLine(project, line.indexes, 'Thanks for calling. Call me on 415 555 0199.');
    const first = linesOf(fixed)[0];
    // Seven words became nine.
    expect(fixed.words.length).toBe(project.words.length + 2);
    expect(first.line.start).toBeCloseTo(line.line.start, 6);
    expect(fixed.words[8].end).toBeLessThanOrEqual(line.line.end + 1e-9);
    for (let i = 1; i < fixed.words.length; i++) expect(fixed.words[i].start).toBeGreaterThanOrEqual(fixed.words[i - 1].start);
    expect(fixed.words.slice(0, 9).filter((w) => w.bleep).map((w) => w.text)).toEqual(['415', '555', '0199.']);
  });

  it('swaps the two sides everywhere', () => {
    const project = open();
    const swapped = swapSides(project);
    expect(swapped.agentChannel).toBe(1);
    expect(swapped.words[0].speaker).toBe('caller');
    const { clip } = makeClip(swapped, DEFAULT_SETTINGS);
    expect(clip.lines[0].speaker).toBe('caller');
    expect(swapSides(swapped).words.map((w) => w.speaker)).toEqual(project.words.map((w) => w.speaker));
  });

  it('gives one line to the other speaker only when the channels do not decide', () => {
    const project = open();
    expect(flipLine(project, [0, 1, 2])).toBe(project);
    const mono = withWords(openRecording({ sampleRate: stereo.sampleRate, channels: [toMono(stereo)] }, 'call.mp3'), plainWords(), true);
    const flipped = flipLine(mono, [0, 1, 2]);
    expect(flipped.words.slice(0, 4).map((w) => w.speaker)).toEqual(['caller', 'caller', 'caller', 'agent']);
  });

  it('makes a clip of the chosen lines only', () => {
    const project = open();
    const lines = linesOf(project);
    const from = lines.find((l) => textOf(l.line).startsWith('I have Friday'))!;
    const to = lines.find((l) => textOf(l.line).startsWith('Two'))!;
    const range = rangeOver(project, from.line, to.line);
    expect(range.start).toBeCloseTo(from.line.start - 0.3, 6);
    expect(range.end).toBeCloseTo(to.line.end + 0.3, 6);
    const { clip, scene } = makeClip(project, { ...DEFAULT_SETTINGS, range, format: 'square', brand: { ...DEFAULT_SETTINGS.brand, name: 'Bright Smile Dental', cta: 'brightsmile.example' } });
    expect(clip.words[0].text).toBe('I');
    expect(clip.words[clip.words.length - 1].text).toBe('please.');
    expect(clip.bleeps).toEqual([]);
    expect(clip.duration).toBeLessThan(8);
    expect(scene.width).toBe(1080);
    expect(scene.height).toBe(1080);
    expect(scene.duration).toBeGreaterThan(clip.duration);
    // Either order of the two lines gives the same stretch.
    expect(rangeOver(project, to.line, from.line)).toEqual(range);
  });

  it('builds the same clip in two steps: the sound once, the picture as often as the look changes', () => {
    const project = open();
    const whole = makeClip(project, DEFAULT_SETTINGS);
    const cut = cutClip(project, DEFAULT_SETTINGS);
    expect(cut.duration).toBe(whole.clip.duration);
    expect(cut.bleeps).toEqual(whole.clip.bleeps);
    expect(sceneFor(cut, DEFAULT_SETTINGS)).toEqual(whole.scene);
    // A new look reuses the cut sound and only changes the scene.
    const square = sceneFor(cut, { ...DEFAULT_SETTINGS, format: 'square', brand: { ...DEFAULT_SETTINGS.brand, name: 'Bright Smile Dental' } });
    expect([square.width, square.height]).toEqual([1080, 1080]);
    expect(square.brand.name).toBe('Bright Smile Dental');
    expect(square.lines).toBe(cut.lines);
  });

  it('hides a word without mixing the sound again, and gets the same clip as from scratch', () => {
    const project = open();
    const mix = mixFor(project, DEFAULT_SETTINGS);
    const untouched = Float32Array.from(mix.mono);
    // Sample by sample in a plain loop: comparing arrays this long with `toEqual` takes seconds.
    const same = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((value, i) => value === b[i]);
    const at = project.words.findIndex((w) => w.text === 'Friday?');
    const changed = toggleWord(project, at);
    const quick = clipFrom(mix, changed);
    const scratch = cutClip(changed, DEFAULT_SETTINGS);
    expect(quick.bleeps).toEqual(scratch.bleeps);
    expect(quick.bleeps.length).toBe(cutClip(project, DEFAULT_SETTINGS).bleeps.length + 1);
    expect(same(quick.audio.channels[0], scratch.audio.channels[0])).toBe(true);
    expect(same(quick.levels.agent.values, scratch.levels.agent.values) && same(quick.levels.caller.values, scratch.levels.caller.values)).toBe(true);
    // The kept mix is not written to: the next change starts from clean sound.
    expect(same(mix.mono, untouched)).toBe(true);
    expect(same(clipFrom(mix, project).audio.channels[0], cutClip(project, DEFAULT_SETTINGS).audio.channels[0])).toBe(true);
    // And the tone really is in the changed clip, where the plain one has speech.
    expect(same(quick.audio.channels[0], clipFrom(mix, project).audio.channels[0])).toBe(false);
  });
});
