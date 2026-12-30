import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toMono } from '../src/audio/pcm';
import { decodeWav } from '../src/audio/wav';
import { tellApart } from '../src/speakers/apart';
import { forPitch, framePitch, pitchBetween, PITCH_RATE } from '../src/speakers/pitch';
import type { Speaker, Word } from '../src/types';

const RATE = 16000;

/** A voice-like sound: a buzz at `hz` with overtones. `phone` removes the lowest tone, as a phone line does. */
function voice(seconds: number, hz: number, level = 0.3, phone = false, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let k = phone ? 3 : 1; k <= 8; k++) v += Math.sin((2 * Math.PI * hz * k * i) / rate) / k;
    out[i] = v * level;
  }
  return out;
}

function noise(seconds: number, level = 0.3, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = (seed / 2147483647 - 0.5) * 2 * level;
  }
  return out;
}

describe('pitch', () => {
  it('finds how high a voice is', () => {
    for (const hz of [90, 120, 180, 220, 300]) {
      const frame = voice(0.048, hz, 0.3, false, PITCH_RATE);
      expect(framePitch(frame)).toBeGreaterThan(hz * 0.97);
      expect(framePitch(frame)).toBeLessThan(hz * 1.03);
    }
  });

  it('still finds it on phone sound, where the lowest tone is missing', () => {
    const pitch = pitchBetween(forPitch(voice(1, 110, 0.3, true), RATE), 0, 1);
    expect(pitch).toBeGreaterThan(105);
    expect(pitch).toBeLessThan(115);
  });

  it('says nothing for silence and noise', () => {
    expect(framePitch(new Float32Array(384))).toBeNull();
    expect(pitchBetween(forPitch(noise(1), RATE), 0, 1)).toBeNull();
    expect(pitchBetween(forPitch(voice(1, 150), RATE), 0.2, 0.22)).toBeNull();
  });
});

describe('telling two speakers apart on one channel', () => {
  /** High voice, low voice, high, low, with 0.7 s between. */
  function call(first: number, second: number): { samples: Float32Array; words: Word[] } {
    const samples = new Float32Array(9 * RATE);
    const words: Word[] = [];
    for (let turn = 0; turn < 4; turn++) {
      const start = 0.5 + turn * 2.1;
      samples.set(voice(1.4, turn % 2 === 0 ? first : second, 0.3, turn % 2 === 1), Math.round(start * RATE));
      words.push({ text: `one${turn}`, start, end: start + 0.7, speaker: 'agent' }, { text: `two${turn}`, start: start + 0.7, end: start + 1.4, speaker: 'agent' });
    }
    return { samples, words };
  }

  it('gives the voice that speaks first to the agent, whichever is higher', () => {
    for (const [first, second] of [[210, 115], [115, 210]]) {
      const { samples, words } = call(first, second);
      const result = tellApart(samples, RATE, words);
      expect(result.confident).toBe(true);
      expect(result.words.map((w) => w.speaker)).toEqual(['agent', 'agent', 'caller', 'caller', 'agent', 'agent', 'caller', 'caller']);
      expect(Math.abs(result.pitch!.agent - first)).toBeLessThan(8);
      expect(Math.abs(result.pitch!.caller - second)).toBeLessThan(8);
    }
  });

  it('keeps everything else about the words', () => {
    const { samples, words } = call(210, 115);
    words[2].bleep = true;
    const result = tellApart(samples, RATE, words);
    expect(result.words[2]).toMatchObject({ text: 'one1', bleep: true, start: words[2].start, end: words[2].end });
    expect(words[2].speaker).toBe('agent');
  });

  it('takes turns at the pauses, and says it is unsure, when the voices sound alike', () => {
    const { samples, words } = call(150, 152);
    const result = tellApart(samples, RATE, words);
    expect(result.confident).toBe(false);
    expect(result.pitch).toBeNull();
    expect(result.words.map((w) => w.speaker)).toEqual(['agent', 'agent', 'caller', 'caller', 'agent', 'agent', 'caller', 'caller']);
  });

  it('copes with nothing', () => {
    expect(tellApart(new Float32Array(100), RATE, [])).toEqual({ words: [], confident: false, pitch: null });
  });

  const wav = 'fixtures/demo-call-stereo.wav';
  it.skipIf(!existsSync(wav))('gets the demo call right when its two channels are mixed into one', () => {
    const pcm = decodeWav(readFileSync(wav));
    const truth = JSON.parse(readFileSync('fixtures/demo-call.truth.json', 'utf8')) as { words: Word[] };
    const result = tellApart(toMono(pcm), pcm.sampleRate, truth.words.map((w) => ({ ...w, speaker: 'agent' as Speaker })));
    const right = result.words.filter((w, i) => w.speaker === truth.words[i].speaker).length;
    expect(result.confident).toBe(true);
    expect(right).toBe(truth.words.length);
    expect(result.pitch!.agent).toBeGreaterThan(result.pitch!.caller);
  });
});
