import { resample, toMono } from '../audio/pcm';
import type { Pcm } from '../types';

/*
 * The numbers behind a video file: how many pictures, how many bits, and the sound cut to the video's length.
 * No browser needed, so these are tested in Node.
 */

/** The sample rate players and social sites expect. */
export const AUDIO_RATE = 48000;
/** Plenty for speech, and a rate every AAC encoder accepts. */
export const AUDIO_BITRATE = 128_000;

/** How many pictures a video of this length has. At least one. */
export function frameCount(duration: number, fps: number): number {
  return Math.max(1, Math.round(duration * fps));
}

/**
 * A video bitrate that keeps small text crisp without a huge file:
 * about 0.085 bits for every pixel of every picture, never under 2.5 or over 8 Mbit/s.
 */
export function videoBitrate(width: number, height: number, fps: number): number {
  const wanted = width * height * fps * 0.085;
  return Math.round(Math.min(8_000_000, Math.max(2_500_000, wanted)) / 1000) * 1000;
}

/**
 * The clip's sound as one channel at 48 kHz and exactly as long as the video:
 * silence is added when the video runs longer (the last screen), and a longer sound is faded out.
 */
export function soundtrack(audio: Pcm, duration: number, rate = AUDIO_RATE): Float32Array {
  const length = Math.max(0, Math.round(duration * rate));
  const out = new Float32Array(length);
  if (!audio.channels.length || !audio.channels[0].length || !length) return out;
  const voice = resample(toMono(audio), audio.sampleRate, rate);
  const count = Math.min(length, voice.length);
  for (let i = 0; i < count; i++) {
    const v = voice[i];
    // A broken sample must not reach the encoder; neither may anything past full scale.
    out[i] = v !== v ? 0 : v > 1 ? 1 : v < -1 ? -1 : v;
  }
  if (voice.length > length) {
    const fade = Math.min(length, Math.round(0.02 * rate));
    for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
  }
  return out;
}

/** Cuts `total` into stretches of at most `size`, in order. */
export function pieces(total: number, size: number): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const step = Math.max(1, Math.floor(size));
  for (let start = 0; start < total; start += step) out.push({ start, end: Math.min(total, start + step) });
  return out;
}

/** A file name that is safe everywhere: "bright-smile-dental-vertical.mp4". */
export function fileName(name: string, format: string, extension: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  return `${slug || 'clip'}-${format}.${extension.replace(/^\./, '')}`;
}
