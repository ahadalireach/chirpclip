import { describe, expect, it } from 'vitest';
import { AUDIO_RATE, fileName, frameCount, pieces, soundtrack, videoBitrate } from '../src/export/plan';
import type { Pcm } from '../src/types';

function tone(seconds: number, rate: number, hz = 440, level = 0.5): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / rate) * level;
  return out;
}

function rms(samples: Float32Array, from = 0, to = samples.length): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

describe('counting pictures', () => {
  it('rounds to whole pictures and never returns none', () => {
    expect(frameCount(49.96, 30)).toBe(1499);
    expect(frameCount(1, 30)).toBe(30);
    expect(frameCount(0.01, 30)).toBe(1);
    expect(frameCount(0, 30)).toBe(1);
  });
});

describe('video bitrate', () => {
  it('grows with the picture and stays inside its limits', () => {
    const vertical = videoBitrate(1080, 1920, 30);
    const square = videoBitrate(1080, 1080, 30);
    expect(vertical).toBe(videoBitrate(1920, 1080, 30));
    expect(vertical).toBeGreaterThan(square);
    expect(vertical).toBeGreaterThanOrEqual(4_000_000);
    expect(vertical).toBeLessThanOrEqual(8_000_000);
    expect(videoBitrate(320, 240, 30)).toBe(2_500_000);
    expect(videoBitrate(3840, 2160, 60)).toBe(8_000_000);
    expect(vertical % 1000).toBe(0);
  });
});

describe('the soundtrack', () => {
  it('is one channel at 48 kHz and exactly as long as the video', () => {
    const audio: Pcm = { sampleRate: 16000, channels: [tone(2, 16000)] };
    const out = soundtrack(audio, 3.5);
    expect(out.length).toBe(3.5 * AUDIO_RATE);
    // The voice is still there, at the same loudness, and the rest is silence.
    expect(rms(out, 0.1 * AUDIO_RATE, 1.9 * AUDIO_RATE)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(rms(out, 2.1 * AUDIO_RATE, out.length)).toBe(0);
  });

  it('keeps the pitch when the sample rate changes', () => {
    const out = soundtrack({ sampleRate: 16000, channels: [tone(1, 16000, 1000)] }, 1);
    // Count the upward zero crossings: 1 kHz for one second is about 1000 of them.
    let crossings = 0;
    for (let i = 1; i < out.length; i++) if (out[i - 1] < 0 && out[i] >= 0) crossings++;
    expect(crossings).toBeGreaterThan(990);
    expect(crossings).toBeLessThan(1010);
  });

  it('mixes two channels into one', () => {
    const left = tone(1, AUDIO_RATE, 440, 0.8);
    const out = soundtrack({ sampleRate: AUDIO_RATE, channels: [left, new Float32Array(left.length)] }, 1);
    expect(out.length).toBe(AUDIO_RATE);
    expect(rms(out)).toBeCloseTo(0.4 / Math.SQRT2, 2);
  });

  it('fades out a sound that is longer than the video, with no click at the end', () => {
    const out = soundtrack({ sampleRate: AUDIO_RATE, channels: [tone(3, AUDIO_RATE)] }, 2);
    expect(out.length).toBe(2 * AUDIO_RATE);
    expect(Math.abs(out[out.length - 1])).toBeLessThan(0.001);
    expect(rms(out, 0, AUDIO_RATE)).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });

  it('never passes a broken or too loud sample on', () => {
    const samples = new Float32Array([0.2, NaN, 3, -3, 0.1]);
    const out = soundtrack({ sampleRate: AUDIO_RATE, channels: [samples] }, 5 / AUDIO_RATE);
    expect(Array.from(out)).toEqual([expect.closeTo(0.2, 5), 0, 1, -1, expect.closeTo(0.1, 5)]);
  });

  it('is silence when there is no sound at all', () => {
    expect(rms(soundtrack({ sampleRate: 16000, channels: [] }, 1))).toBe(0);
    expect(soundtrack({ sampleRate: 16000, channels: [new Float32Array(0)] }, 1).length).toBe(AUDIO_RATE);
    expect(soundtrack({ sampleRate: 16000, channels: [tone(1, 16000)] }, 0).length).toBe(0);
  });
});

describe('cutting into pieces', () => {
  it('covers everything once, in order', () => {
    expect(pieces(10, 4)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }, { start: 8, end: 10 }]);
    expect(pieces(8, 4)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }]);
    expect(pieces(0, 4)).toEqual([]);
    expect(pieces(3, 0)).toEqual([{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }]);
  });
});

describe('file names', () => {
  it('makes a plain name out of any business name', () => {
    expect(fileName('Bright Smile Dental', 'vertical', 'mp4')).toBe('bright-smile-dental-vertical.mp4');
    expect(fileName('  Café Olé!  ', 'square', '.webm')).toBe('cafe-ole-square.webm');
    expect(fileName('../../etc/passwd', 'wide', 'mp4')).toBe('etc-passwd-wide.mp4');
    expect(fileName('', 'wide', 'mp4')).toBe('clip-wide.mp4');
    expect(fileName('日本語', 'wide', 'mp4')).toBe('clip-wide.mp4');
    expect(fileName('a'.repeat(200), 'wide', 'mp4').length).toBeLessThanOrEqual(48 + '-wide.mp4'.length);
  });
});
