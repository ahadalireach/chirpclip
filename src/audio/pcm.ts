import type { Pcm } from '../types';

/** Length of the sound in seconds. */
export function durationOf(pcm: Pcm): number {
  return pcm.channels.length ? pcm.channels[0].length / pcm.sampleRate : 0;
}

/** All channels averaged into one. */
export function toMono(pcm: Pcm): Float32Array {
  const n = pcm.channels.length ? pcm.channels[0].length : 0;
  if (pcm.channels.length === 1) return pcm.channels[0];
  const out = new Float32Array(n);
  for (const channel of pcm.channels) for (let i = 0; i < n; i++) out[i] += channel[i];
  const scale = 1 / Math.max(1, pcm.channels.length);
  for (let i = 0; i < n; i++) out[i] *= scale;
  return out;
}

/**
 * Changes the sample rate with a windowed-sinc filter, so speech stays clean when going down to 16 kHz.
 * Returns the same array when the rates already match.
 */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to || samples.length === 0) return samples;
  const ratio = from / to;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  // When going down, widen the filter so nothing above the new limit folds back in.
  const scale = Math.max(1, ratio);
  const half = Math.ceil(8 * scale);
  for (let i = 0; i < outLength; i++) {
    const center = i * ratio;
    const first = Math.max(0, Math.ceil(center - half));
    const last = Math.min(samples.length - 1, Math.floor(center + half));
    let sum = 0;
    let weight = 0;
    for (let j = first; j <= last; j++) {
      const x = (j - center) / scale;
      const w = sinc(x) * hann(x / 8);
      sum += samples[j] * w;
      weight += w;
    }
    out[i] = weight !== 0 ? sum / weight : 0;
  }
  return out;
}

function sinc(x: number): number {
  if (x === 0) return 1;
  const p = Math.PI * x;
  return Math.sin(p) / p;
}

function hann(x: number): number {
  return Math.abs(x) >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x);
}

/** How loud the sound is over time: one RMS value every `hop` seconds. */
export interface Envelope {
  /** Seconds between two values. */
  hop: number;
  values: Float32Array;
}

/** Loudness (RMS, 0 to 1) in short steps. Default: a value every 10 ms, each over a 25 ms window. */
export function envelope(samples: Float32Array, sampleRate: number, hop = 0.01, window = 0.025): Envelope {
  const step = Math.max(1, Math.round(hop * sampleRate));
  const size = Math.max(step, Math.round(window * sampleRate));
  const count = Math.max(1, Math.ceil(samples.length / step));
  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const center = i * step;
    const from = Math.max(0, center - (size >> 1));
    const to = Math.min(samples.length, from + size);
    let sum = 0;
    for (let j = from; j < to; j++) sum += samples[j] * samples[j];
    values[i] = to > from ? Math.sqrt(sum / (to - from)) : 0;
  }
  return { hop: step / sampleRate, values };
}

/** Loudness at one moment, between the two nearest values. */
export function levelAt(env: Envelope, time: number): number {
  const x = time / env.hop;
  if (!(x > 0)) return env.values[0] ?? 0;
  const i = Math.floor(x);
  if (i >= env.values.length - 1) return env.values[env.values.length - 1] ?? 0;
  const f = x - i;
  return env.values[i] * (1 - f) + env.values[i + 1] * f;
}

/** The loudest RMS value, used to scale meters and waveforms. */
export function peakLevel(env: Envelope): number {
  let max = 0;
  for (let i = 0; i < env.values.length; i++) if (env.values[i] > max) max = env.values[i];
  return max;
}

/** `count` bar heights (0 to 1) for a waveform of the stretch from `start` to `end`. */
export function bars(env: Envelope, start: number, end: number, count: number): Float32Array {
  const out = new Float32Array(count);
  const peak = peakLevel(env) || 1;
  const width = (end - start) / count;
  for (let i = 0; i < count; i++) {
    const from = Math.max(0, Math.floor((start + i * width) / env.hop));
    const to = Math.min(env.values.length, Math.max(from + 1, Math.ceil((start + (i + 1) * width) / env.hop)));
    let max = 0;
    for (let j = from; j < to; j++) if (env.values[j] > max) max = env.values[j];
    // A gentle curve so quiet speech still shows.
    out[i] = Math.pow(Math.min(1, max / peak), 0.6);
  }
  return out;
}

/** A copy with its own sample arrays. */
export function clonePcm(pcm: Pcm): Pcm {
  return { sampleRate: pcm.sampleRate, channels: pcm.channels.map((c) => new Float32Array(c)) };
}

/** Linear gain so the loudest sample reaches `target` (default just under full scale). Silence stays silent. */
export function normalizeGain(pcm: Pcm, target = 0.89): number {
  let max = 0;
  for (const channel of pcm.channels) for (let i = 0; i < channel.length; i++) {
    const a = Math.abs(channel[i]);
    if (a > max) max = a;
  }
  return max > 1e-4 ? target / max : 1;
}
