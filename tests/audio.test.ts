import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyBleeps } from '../src/audio/bleep';
import { inspectChannels } from '../src/audio/channels';
import { bars, durationOf, envelope, levelAt, normalizeGain, resample, toMono } from '../src/audio/pcm';
import { mergeSpans, overlapShare, speechSpans, totalLength } from '../src/audio/silence';
import { decodeWav, encodeWav } from '../src/audio/wav';
import type { Pcm } from '../src/types';

const RATE = 16000;

function tone(seconds: number, hz = 440, level = 0.5, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / rate) * level;
  return out;
}

function quiet(seconds: number, rate = RATE): Float32Array {
  return new Float32Array(Math.round(seconds * rate));
}

function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Repeatable noise, so tests don't depend on chance. */
function noise(seconds: number, level = 0.4, seed = 7): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let s = seed;
  for (let i = 0; i < out.length; i++) {
    s = (s * 16807) % 2147483647;
    out[i] = ((s / 2147483647) * 2 - 1) * level;
  }
  return out;
}

function crossings(samples: Float32Array): number {
  let count = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 !== samples[i] < 0) count++;
  return count;
}

describe('pcm', () => {
  it('measures length and mixes channels to one', () => {
    const pcm: Pcm = { sampleRate: RATE, channels: [tone(1, 440, 0.4), quiet(1)] };
    expect(durationOf(pcm)).toBeCloseTo(1, 5);
    const mono = toMono(pcm);
    expect(mono.length).toBe(RATE);
    expect(Math.max(...mono.slice(0, 200))).toBeCloseTo(0.2, 1);
  });

  it('resamples without changing pitch or loudness', () => {
    const high = tone(1, 440, 0.5, 48000);
    const low = resample(high, 48000, 16000);
    expect(low.length).toBe(16000);
    // 440 Hz crosses zero 880 times a second at any sample rate.
    expect(Math.abs(crossings(low) - 880)).toBeLessThanOrEqual(2);
    const middle = low.slice(4000, 12000);
    expect(Math.max(...middle)).toBeGreaterThan(0.48);
    expect(Math.max(...middle)).toBeLessThan(0.52);
  });

  it('removes what the lower rate cannot carry', () => {
    // 7 kHz does not fit in an 8 kHz file (limit 4 kHz), so it must be nearly gone, not folded into a false tone.
    const low = resample(tone(1, 7000, 0.5, 48000), 48000, 8000);
    const middle = low.slice(1000, 7000);
    let peak = 0;
    for (const v of middle) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeLessThan(0.05);
  });

  it('returns the same samples when the rate does not change', () => {
    const samples = tone(0.1);
    expect(resample(samples, RATE, RATE)).toBe(samples);
  });

  it('reads loudness over time', () => {
    const env = envelope(join(quiet(0.5), tone(1, 440, 0.5), quiet(0.5)), RATE);
    expect(levelAt(env, 0.2)).toBeLessThan(0.001);
    // RMS of a sine is its peak divided by the square root of two.
    expect(levelAt(env, 1.0)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(levelAt(env, 1.9)).toBeLessThan(0.001);
    expect(levelAt(env, -5)).toBe(env.values[0]);
    expect(levelAt(env, 99)).toBe(env.values[env.values.length - 1]);
  });

  it('makes waveform bars between 0 and 1', () => {
    const env = envelope(join(quiet(0.5), tone(0.5, 440, 0.5), quiet(0.5), tone(0.5, 440, 0.1)), RATE);
    const b = bars(env, 0, 2, 8);
    expect(b.length).toBe(8);
    expect(b[0]).toBeLessThan(0.05);
    expect(b[2]).toBeCloseTo(1, 1);
    expect(b[6]).toBeGreaterThan(0.2);
    expect(b[6]).toBeLessThan(0.6);
    for (const v of b) expect(v).toBeGreaterThanOrEqual(0);
  });

  it('finds the gain that brings the loudest sample to the target', () => {
    expect(normalizeGain({ sampleRate: RATE, channels: [tone(0.2, 440, 0.25)] }, 0.5)).toBeCloseTo(2, 1);
    expect(normalizeGain({ sampleRate: RATE, channels: [quiet(0.2)] })).toBe(1);
  });
});

describe('silence', () => {
  it('finds where someone is talking', () => {
    const env = envelope(join(quiet(0.5), tone(1), quiet(1), tone(0.5), quiet(0.5)), RATE);
    const spans = speechSpans(env);
    expect(spans.length).toBe(2);
    expect(spans[0].start).toBeGreaterThan(0.38);
    expect(spans[0].start).toBeLessThan(0.52);
    expect(spans[0].end).toBeGreaterThan(1.48);
    expect(spans[0].end).toBeLessThan(1.62);
    expect(spans[1].start).toBeGreaterThan(2.38);
    expect(spans[1].end).toBeLessThan(3.12);
  });

  it('ignores clicks and keeps short pauses inside one stretch', () => {
    const env = envelope(join(quiet(0.3), tone(0.02), quiet(0.6), tone(0.4), quiet(0.1), tone(0.4), quiet(0.5)), RATE);
    const spans = speechSpans(env);
    expect(spans.length).toBe(1);
    expect(spans[0].end - spans[0].start).toBeGreaterThan(0.85);
  });

  it('returns nothing for silence', () => {
    expect(speechSpans(envelope(quiet(1), RATE))).toEqual([]);
  });

  it('merges and measures spans', () => {
    const merged = mergeSpans([{ start: 2, end: 3 }, { start: 0, end: 1 }, { start: 0.5, end: 1.5 }, { start: 5, end: 5 }]);
    expect(merged).toEqual([{ start: 0, end: 1.5 }, { start: 2, end: 3 }]);
    expect(mergeSpans([{ start: 0, end: 1 }, { start: 1.2, end: 2 }], 0.25)).toEqual([{ start: 0, end: 2 }]);
    expect(totalLength([{ start: 0, end: 1 }, { start: 0.5, end: 2 }])).toBeCloseTo(2, 6);
    expect(overlapShare([{ start: 0, end: 2 }], [{ start: 1, end: 3 }])).toBeCloseTo(0.5, 6);
    expect(overlapShare([], [{ start: 1, end: 3 }])).toBe(0);
  });
});

describe('bleep', () => {
  it('leaves nothing of the original inside the span, on every channel', () => {
    const pcm: Pcm = { sampleRate: RATE, channels: [noise(2, 0.4, 3), noise(2, 0.4, 11)] };
    const out = applyBleeps(pcm, [{ start: 0.5, end: 1.0 }], { tone: 1000, level: 0.2 });
    const from = 0.5 * RATE;
    const to = 1.0 * RATE;
    for (const channel of out.channels) {
      for (let i = from; i < to; i++) {
        // Only the tone: never louder than its level, and exactly the sine once the soft edge has passed.
        expect(Math.abs(channel[i])).toBeLessThanOrEqual(0.2 + 1e-6);
      }
      const k = from + 2000;
      expect(channel[k]).toBeCloseTo(Math.sin((2 * Math.PI * 1000 * 2000) / RATE) * 0.2, 5);
    }
    // Both channels carry the same tone, so the difference between them is zero there.
    for (let i = from; i < to; i++) expect(out.channels[0][i]).toBe(out.channels[1][i]);
  });

  it('keeps the sound outside the span and does not touch the input', () => {
    const source = noise(2, 0.4, 5);
    const copy = new Float32Array(source);
    const out = applyBleeps({ sampleRate: RATE, channels: [source] }, [{ start: 0.5, end: 1.0 }]);
    expect(source).toEqual(copy);
    expect(out.channels[0][1000]).toBe(source[1000]);
    expect(out.channels[0][1.5 * RATE]).toBe(source[1.5 * RATE]);
    // Right at the edge the original has faded to nothing.
    expect(out.channels[0][0.5 * RATE - 1]).toBe(0);
    expect(out.channels[0][1.0 * RATE]).toBe(0);
  });

  it('handles spans at the very start and end, and overlapping ones', () => {
    const pcm: Pcm = { sampleRate: RATE, channels: [noise(1)] };
    const out = applyBleeps(pcm, [{ start: -1, end: 0.1 }, { start: 0.05, end: 0.2 }, { start: 0.9, end: 5 }]);
    expect(out.channels[0].length).toBe(RATE);
    expect(Math.abs(out.channels[0][100])).toBeLessThanOrEqual(0.16 + 1e-6);
    expect(Math.abs(out.channels[0][RATE - 100])).toBeLessThanOrEqual(0.16 + 1e-6);
  });
});

describe('wav', () => {
  it('writes and reads back two channels', () => {
    const pcm: Pcm = { sampleRate: 22050, channels: [tone(0.1, 300, 0.7, 22050), noise(0.2).slice(0, 2205)] };
    const back = decodeWav(encodeWav(pcm));
    expect(back.sampleRate).toBe(22050);
    expect(back.channels.length).toBe(2);
    expect(back.channels[0].length).toBe(2205);
    for (let i = 0; i < 2205; i += 97) {
      expect(back.channels[0][i]).toBeCloseTo(pcm.channels[0][i], 3);
      expect(back.channels[1][i]).toBeCloseTo(pcm.channels[1][i], 3);
    }
  });

  it('clips samples that are too loud instead of wrapping around', () => {
    const back = decodeWav(encodeWav({ sampleRate: RATE, channels: [new Float32Array([2, -2, 0])] }));
    expect(back.channels[0][0]).toBeCloseTo(1, 3);
    expect(back.channels[0][1]).toBeCloseTo(-1, 3);
  });

  it('pads a short channel with silence instead of writing rubbish', () => {
    const back = decodeWav(encodeWav({ sampleRate: RATE, channels: [new Float32Array([0.5, 0.5, 0.5]), new Float32Array([0.25, Number.NaN])] }));
    expect(back.channels[0].length).toBe(3);
    expect(back.channels[1].length).toBe(3);
    expect(back.channels[1][0]).toBeCloseTo(0.25, 3);
    expect(back.channels[1][1]).toBe(0);
    expect(back.channels[1][2]).toBe(0);
  });

  it('reads 8, 24 and 32-bit files and floats', () => {
    const header = (format: number, bits: number, dataBytes: number) => {
      const view = new DataView(new ArrayBuffer(44 + dataBytes));
      const text = (at: number, value: string) => [...value].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
      text(0, 'RIFF');
      view.setUint32(4, 36 + dataBytes, true);
      text(8, 'WAVE');
      text(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, format, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 8000, true);
      view.setUint32(28, (8000 * bits) / 8, true);
      view.setUint16(32, bits / 8, true);
      view.setUint16(34, bits, true);
      text(36, 'data');
      view.setUint32(40, dataBytes, true);
      return view;
    };
    const eight = header(1, 8, 2);
    eight.setUint8(44, 255);
    eight.setUint8(45, 0);
    expect(decodeWav(eight.buffer).channels[0][0]).toBeCloseTo(0.992, 2);
    expect(decodeWav(eight.buffer).channels[0][1]).toBeCloseTo(-1, 3);

    const twentyFour = header(1, 24, 6);
    [0xff, 0xff, 0x7f, 0x00, 0x00, 0x80].forEach((b, i) => twentyFour.setUint8(44 + i, b));
    expect(decodeWav(twentyFour.buffer).channels[0][0]).toBeCloseTo(1, 4);
    expect(decodeWav(twentyFour.buffer).channels[0][1]).toBeCloseTo(-1, 4);

    const thirtyTwo = header(1, 32, 4);
    thirtyTwo.setInt32(44, -0x40000000, true);
    expect(decodeWav(thirtyTwo.buffer).channels[0][0]).toBeCloseTo(-0.5, 6);

    const float = header(3, 32, 4);
    float.setFloat32(44, 0.25, true);
    expect(decodeWav(float.buffer).channels[0][0]).toBe(0.25);
    expect(decodeWav(float.buffer).sampleRate).toBe(8000);
  });

  it('says so when a WAV file is compressed', () => {
    const bytes = encodeWav({ sampleRate: RATE, channels: [new Float32Array(4)] });
    new DataView(bytes.buffer).setUint16(20, 85, true);
    expect(() => decodeWav(bytes)).toThrow(/compressed/);
  });

  it('rejects files that are not WAV', () => {
    expect(() => decodeWav(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toThrow(/WAV/);
  });
});

const fixture = new URL('../fixtures/demo-call-stereo.wav', import.meta.url);
const truthFile = new URL('../fixtures/demo-call.truth.json', import.meta.url);

describe.skipIf(!existsSync(fixture))('the demo call', () => {
  const pcm = existsSync(fixture) ? decodeWav(readFileSync(fixture)) : { sampleRate: RATE, channels: [] };
  const truth = JSON.parse(readFileSync(truthFile, 'utf8')) as { duration: number; lines: { speaker: string; start: number; end: number }[] };

  it('decodes with the right shape', () => {
    expect(pcm.sampleRate).toBe(16000);
    expect(pcm.channels.length).toBe(2);
    expect(durationOf(pcm)).toBeCloseTo(truth.duration, 1);
  });

  it('is recognised as one speaker per channel, agent first', () => {
    const report = inspectChannels(pcm);
    expect(report.kind).toBe('split');
    expect(report.first).toBe(0);
    expect(report.speech.length).toBe(2);
  });

  it('has speech where the script says each side talks', () => {
    const report = inspectChannels(pcm);
    for (const [index, speaker] of ['agent', 'caller'].entries()) {
      const said = truth.lines.filter((l) => l.speaker === speaker).map((l) => ({ start: l.start, end: l.end }));
      // Nearly all detected speech falls inside that speaker's lines.
      expect(overlapShare(report.speech[index], said)).toBeGreaterThan(0.9);
      // And every line is mostly speech (the voices pause between sentences, so never all of it).
      for (const line of said) expect(overlapShare([line], report.speech[index])).toBeGreaterThan(0.5);
    }
  });

  it('is treated as mixed when both channels carry the same sound', () => {
    const mono = toMono(pcm);
    expect(inspectChannels({ sampleRate: pcm.sampleRate, channels: [mono, mono] }).kind).toBe('mixed');
    expect(inspectChannels({ sampleRate: pcm.sampleRate, channels: [mono] }).kind).toBe('mixed');
  });
});
