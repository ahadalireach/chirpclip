import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inspectChannels } from '../src/audio/channels';
import { durationOf, peakLevel } from '../src/audio/pcm';
import { decodeWav } from '../src/audio/wav';
import { PITCH, SOFT } from '../src/audio/bleep';
import { buildClip, finishClip, mixClip, type ClipSource } from '../src/clip/build';
import { markPrivate } from '../src/privacy/detect';
import { textOf } from '../src/transcript/lines';
import type { Pcm, Word } from '../src/types';

const RATE = 8000;

function tone(seconds: number, hz: number, level: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / RATE) * level;
  return out;
}

/** A 10 s recording: the agent (loud) talks from 1 to 3 s on channel 0, the caller (quiet) from 6 to 8 s on channel 1. */
function recording(): ClipSource {
  const agent = new Float32Array(10 * RATE);
  const caller = new Float32Array(10 * RATE);
  agent.set(tone(2, 220, 0.6), 1 * RATE);
  caller.set(tone(2, 330, 0.06), 6 * RATE);
  const words: Word[] = [
    { text: 'Hello', start: 1, end: 2, speaker: 'agent' },
    { text: 'there.', start: 2, end: 3, speaker: 'agent' },
    { text: 'It', start: 6, end: 6.5, speaker: 'caller' },
    { text: 'is', start: 6.5, end: 7, speaker: 'caller' },
    { text: '415-555-0142.', start: 7, end: 8, speaker: 'caller', bleep: true, reason: 'number' },
  ];
  return { pcm: { sampleRate: RATE, channels: [agent, caller] }, split: true, agentChannel: 0, words, speech: [{ start: 1, end: 3 }, { start: 6, end: 8 }] };
}

function rms(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.round((to - from) * RATE));
}

describe('building a clip', () => {
  it('shortens the long wait and keeps words and sound in step', () => {
    const clip = buildClip(recording());
    // 3 s of quiet between the turns becomes 0.9 s; the ends are trimmed to 0.25 s and 0.45 s.
    expect(clip.duration).toBeCloseTo(0.25 + 2 + 0.9 + 2 + 0.45, 3);
    expect(durationOf(clip.audio)).toBeCloseTo(clip.duration, 3);
    expect(clip.audio.channels.length).toBe(1);
    expect(clip.jumps.length).toBe(1);
    expect(clip.jumps[0].removed).toBeCloseTo(2.1, 3);
    expect(clip.words.map((w) => w.text)).toEqual(['Hello', 'there.', 'It', 'is', '415-555-0142.']);
    expect(clip.words[0].start).toBeCloseTo(0.25, 3);
    expect(clip.words[2].start).toBeCloseTo(0.25 + 2 + 0.9, 3);
    expect(clip.lines.map(textOf)).toEqual(['Hello there.', 'It is 415-555-0142.']);
  });

  it('keeps the recording whole when asked to', () => {
    const clip = buildClip(recording(), { pauses: 'keep' });
    expect(clip.duration).toBe(10);
    expect(clip.jumps).toEqual([]);
    expect(clip.words[0].start).toBe(1);
  });

  it('uses only the chosen stretch', () => {
    const clip = buildClip(recording(), { from: 5, to: 9, pauses: 'keep' });
    expect(clip.duration).toBe(4);
    expect(clip.words.map((w) => w.text)).toEqual(['It', 'is', '415-555-0142.']);
    expect(clip.words[0].start).toBeCloseTo(1, 6);
  });

  it('brings a quiet voice up to the loud one', () => {
    const source = recording();
    const raw = buildClip(source, { pauses: 'keep', balance: false });
    const balanced = buildClip(source, { pauses: 'keep' });
    // As recorded the caller is ten times quieter; balanced, the two are within a few percent.
    expect(rms(raw.audio.channels[0], 1.2, 2.8) / rms(raw.audio.channels[0], 6.1, 6.7)).toBeGreaterThan(8);
    const ratio = rms(balanced.audio.channels[0], 1.2, 2.8) / rms(balanced.audio.channels[0], 6.1, 6.7);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.25);
    let peak = 0;
    for (const v of balanced.audio.channels[0]) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThanOrEqual(0.9);
  });

  it('covers the private word with the tone and nothing else', () => {
    const clip = buildClip(recording(), { pauses: 'keep' });
    expect(clip.bleeps.length).toBe(1);
    // No pause between "is" and the number, so the tone starts a quarter second into "is": where one word ends
    // and the next starts is never known exactly.
    expect(clip.bleeps[0].start).toBeCloseTo(6.75, 3);
    expect(clip.bleeps[0].end).toBeCloseTo(8.14, 3);
    const audio = clip.audio.channels[0];
    // Inside: exactly the soft tone, so nothing of the 330 Hz voice is left. (A moment where the tone is not at zero.)
    const k = Math.round(7.5 * RATE) + 3;
    const from = Math.floor(6.75 * RATE);
    expect(Math.abs(Math.sin((2 * Math.PI * PITCH * (k - from)) / RATE))).toBeGreaterThan(0.5);
    expect(audio[k]).toBeCloseTo(Math.sin((2 * Math.PI * PITCH * (k - from)) / RATE) * SOFT, 5);
    // Before it, the voice is untouched.
    const plain = buildClip({ ...recording(), words: recording().words.map((w) => ({ ...w, bleep: false })) }, { pauses: 'keep' });
    expect(plain.bleeps).toEqual([]);
    expect(audio[Math.round(6.4 * RATE)]).toBe(plain.audio.channels[0][Math.round(6.4 * RATE)]);
    expect(audio[k]).not.toBe(plain.audio.channels[0][k]);
  });

  it('can leave silence where a private word was, and keeps the tone soft otherwise', () => {
    const mix = mixClip(recording(), { pauses: 'keep' });
    const loud = (clip: { audio: { channels: Float32Array[] } }, from: number, to: number) => {
      const samples = clip.audio.channels[0];
      let peak = 0;
      for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) peak = Math.max(peak, Math.abs(samples[i]));
      return peak;
    };
    const toned = finishClip(mix, recording());
    const quiet = finishClip(mix, recording(), 'silence');
    const { start, end } = toned.bleeps[0];
    // The tone is there, and well under the voices.
    expect(loud(toned, start + 0.1, end - 0.1)).toBeGreaterThan(SOFT * 0.6);
    expect(loud(toned, start + 0.1, end - 0.1)).toBeLessThanOrEqual(SOFT + 1e-6);
    // With silence there is nothing at all, and the same stretch is covered.
    expect(loud(quiet, start, end)).toBe(0);
    expect(quiet.bleeps).toEqual(toned.bleeps);
    // Outside it the two are the same sound.
    expect(quiet.audio.channels[0][Math.round((start - 0.5) * RATE)]).toBe(toned.audio.channels[0][Math.round((start - 0.5) * RATE)]);
  });

  it('covers a private word even when the chosen stretch cuts it in half', () => {
    // The stretch ends in the middle of the phone number, so the word has no caption, but its first half is still heard.
    const clip = buildClip(recording(), { from: 5, to: 7.4, pauses: 'keep' });
    expect(clip.words.map((w) => w.text)).toEqual(['It', 'is']);
    expect(clip.bleeps.length).toBe(1);
    expect(clip.bleeps[0].start).toBeCloseTo(1.75, 3);
    expect(clip.bleeps[0].end).toBeCloseTo(2.4, 3);
  });

  it('knows how loud each speaker is, whichever channel the agent is on', () => {
    const clip = buildClip(recording(), { pauses: 'keep' });
    expect(peakLevel(clip.levels.agent)).toBeGreaterThan(0.05);
    expect(clip.levels.agent.values[Math.round(2 / clip.levels.agent.hop)]).toBeGreaterThan(0.05);
    expect(clip.levels.agent.values[Math.round(7 / clip.levels.agent.hop)]).toBe(0);
    expect(clip.levels.caller.values[Math.round(6.5 / clip.levels.caller.hop)]).toBeGreaterThan(0.05);

    const source = recording();
    const swapped: ClipSource = { ...source, pcm: { sampleRate: RATE, channels: [source.pcm.channels[1], source.pcm.channels[0]] }, agentChannel: 1 };
    const other = buildClip(swapped, { pauses: 'keep' });
    expect(other.levels.agent.values[Math.round(2 / other.levels.agent.hop)]).toBeGreaterThan(0.05);
    expect(other.levels.caller.values[Math.round(2 / other.levels.caller.hop)]).toBe(0);
  });

  it('tells the speakers apart by their words when everyone is on one channel', () => {
    const source = recording();
    const mixed = new Float32Array(10 * RATE);
    for (let i = 0; i < mixed.length; i++) mixed[i] = source.pcm.channels[0][i] + source.pcm.channels[1][i] * 5;
    const clip = buildClip({ ...source, pcm: { sampleRate: RATE, channels: [mixed] }, split: false }, { pauses: 'keep' });
    expect(clip.audio.channels.length).toBe(1);
    expect(clip.levels.agent.values[Math.round(2 / clip.levels.agent.hop)]).toBeGreaterThan(0.02);
    expect(clip.levels.agent.values[Math.round(7 / clip.levels.agent.hop)]).toBe(0);
    expect(clip.levels.caller.values[Math.round(7 / clip.levels.caller.hop)]).toBeGreaterThan(0.02);
    expect(clip.levels.caller.values[Math.round(2 / clip.levels.caller.hop)]).toBe(0);
  });

  it('copes with a recording that has no sound or no words', () => {
    const silent: Pcm = { sampleRate: RATE, channels: [new Float32Array(RATE), new Float32Array(RATE)] };
    const clip = buildClip({ pcm: silent, split: true, agentChannel: 0, words: [], speech: [] });
    expect(clip.duration).toBe(1);
    expect(clip.lines).toEqual([]);
    expect(clip.bleeps).toEqual([]);
    const none = buildClip({ pcm: { sampleRate: RATE, channels: [] }, split: false, agentChannel: 0, words: [], speech: [] });
    expect(none.duration).toBe(0);
    expect(none.audio.channels[0].length).toBe(0);
  });
});

const fixture = new URL('../fixtures/demo-call-stereo.wav', import.meta.url);

describe.skipIf(!existsSync(fixture))('the demo call, start to finish', () => {
  const pcm = existsSync(fixture) ? decodeWav(readFileSync(fixture)) : { sampleRate: 16000, channels: [] };
  const truth = JSON.parse(readFileSync(new URL('../fixtures/demo-call.truth.json', import.meta.url), 'utf8')) as { duration: number; words: Word[]; lines: { text: string }[] };

  it('hides the name and the phone number, and nothing else', () => {
    const hidden = markPrivate(truth.words).filter((w) => w.bleep).map((w) => w.text);
    expect(hidden).toEqual(['Daniel', 'Brooks.', 'Daniel.', 'four', 'one', 'five,', 'five', 'five', 'five,', 'zero', 'one', 'four', 'two.']);
  });

  it('becomes a clip with every word, three tones and one shortened wait', () => {
    const report = inspectChannels(pcm);
    const clip = buildClip({ pcm, split: report.kind === 'split', agentChannel: report.first, words: markPrivate(truth.words), speech: report.speech.flat() });
    expect(clip.words.length).toBe(truth.words.length);
    expect(clip.words.map((w) => w.text).join(' ')).toBe(truth.lines.map((l) => l.text).join(' '));
    expect(clip.jumps.length).toBe(1);
    expect(clip.duration).toBeLessThan(truth.duration - 1.5);
    // "Daniel Brooks", "Daniel", and the phone number.
    expect(clip.bleeps.length).toBe(3);
    for (const span of clip.bleeps) {
      expect(span.start).toBeGreaterThanOrEqual(0);
      expect(span.end).toBeLessThanOrEqual(clip.duration);
    }
    // Words stay in order and inside the clip.
    for (const word of clip.words) {
      expect(word.start).toBeGreaterThanOrEqual(0);
      expect(word.end).toBeLessThanOrEqual(clip.duration + 0.05);
    }
    // The agent speaks first and last.
    expect(clip.lines[0].speaker).toBe('agent');
    expect(clip.lines[clip.lines.length - 1].speaker).toBe('agent');
  });
});
