import { levelAt, peakLevel, type Envelope } from '../audio/pcm';
import type { Clip } from '../clip/build';
import type { Line, Speaker } from '../types';

/*
 * A scene is everything a template needs to draw any moment of the video: the words with their times,
 * how loud each speaker is, and the texts and colours the person chose. It holds no pictures and no sound,
 * so the same scene gives the same frame in the preview and in the export.
 */

export type Format = 'vertical' | 'square' | 'wide';

export const FORMATS: Record<Format, { width: number; height: number; label: string; hint: string }> = {
  vertical: { width: 1080, height: 1920, label: 'Vertical', hint: '9:16 · Shorts, Reels, TikTok' },
  square: { width: 1080, height: 1080, label: 'Square', hint: '1:1 · LinkedIn, X feed' },
  wide: { width: 1920, height: 1080, label: 'Wide', hint: '16:9 · YouTube, websites' },
};

export const FPS = 30;

/** The words and colours the person sets. */
export interface Brand {
  /** The business or product, shown at the top. */
  name: string;
  /** A small line next to the name. */
  tagline: string;
  /** The agent's name, under its face and over its bubbles. */
  agentName: string;
  /** What the other side is called. */
  callerName: string;
  /** Main colour: the agent's bubbles and highlights. Any CSS colour. */
  accent: string;
  /** A big line above the call. Empty for none. */
  headline: string;
  /** The last screen: what to do next, for example a web address. Empty for no last screen. */
  cta: string;
}

export const DEFAULT_BRAND: Brand = {
  name: 'Your business',
  tagline: 'Voice agent demo',
  agentName: 'Agent',
  callerName: 'Caller',
  accent: '#f0703a',
  headline: '',
  cta: '',
};

export interface Scene {
  format: Format;
  /** Drawing size in units. Templates always draw at this size; the output can be any multiple of it. */
  width: number;
  height: number;
  fps: number;
  /** Length of the call part, in seconds. */
  talk: number;
  /** Length of the last screen (0 for none). */
  outro: number;
  /** Total length. */
  duration: number;
  lines: Line[];
  levels: Record<Speaker, Envelope>;
  /** The loudest moment of each speaker, to scale meters. */
  peaks: Record<Speaker, number>;
  /** Where pauses were shortened. */
  jumps: { at: number; removed: number }[];
  brand: Brand;
  /** "Made with Chirpclip" on the picture. */
  watermark: boolean;
  /** Mark the places where pauses were shortened, and say so in small print. */
  showJumps: boolean;
}

export interface SceneOptions {
  format?: Format;
  brand?: Partial<Brand>;
  watermark?: boolean;
  showJumps?: boolean;
  /** Seconds of last screen. Default 2.4 when there is something to show on it. */
  outro?: number;
}

export function buildScene(clip: Pick<Clip, 'lines' | 'levels' | 'jumps' | 'duration'>, options: SceneOptions = {}): Scene {
  const format = options.format ?? 'vertical';
  const brand: Brand = { ...DEFAULT_BRAND, ...clean(options.brand) };
  const outro = options.outro ?? 2.4;
  const { width, height } = FORMATS[format];
  return {
    format,
    width,
    height,
    fps: FPS,
    talk: clip.duration,
    outro,
    duration: clip.duration + outro,
    lines: clip.lines,
    levels: clip.levels,
    peaks: { agent: peakLevel(clip.levels.agent), caller: peakLevel(clip.levels.caller) },
    jumps: clip.jumps,
    brand,
    watermark: options.watermark ?? true,
    showJumps: options.showJumps ?? true,
  };
}

function clean(brand: Partial<Brand> | undefined): Partial<Brand> {
  const out: Partial<Brand> = {};
  if (!brand) return out;
  for (const [key, value] of Object.entries(brand) as [keyof Brand, string | undefined][]) {
    if (typeof value === 'string') out[key] = value.trim().slice(0, 140);
  }
  if (out.accent === '') delete out.accent;
  if (out.agentName === '') delete out.agentName;
  if (out.callerName === '') delete out.callerName;
  return out;
}

/** How loud a speaker is at a moment, 0 to 1 (1 = their loudest), averaged over a blink of time so it doesn't flicker. */
export function loudness(scene: Scene, speaker: Speaker, time: number): number {
  const peak = scene.peaks[speaker];
  if (!(peak > 0) || time < 0 || time > scene.talk) return 0;
  const env = scene.levels[speaker];
  const level = (levelAt(env, time) + levelAt(env, time - 0.03) + levelAt(env, time - 0.06)) / 3;
  return Math.min(1, Math.sqrt(level / peak));
}

/** How much a speaker "has the floor" at a moment, 0 to 1. Rises quickly when they start a line, falls slowly after it. */
export function presence(scene: Scene, speaker: Speaker, time: number): number {
  let best = 0;
  for (const line of scene.lines) {
    if (line.speaker !== speaker) continue;
    if (time < line.start - 0.25) break;
    const rise = clamp01((time - (line.start - 0.25)) / 0.25);
    const fall = 1 - clamp01((time - line.end - 0.15) / 0.6);
    best = Math.max(best, Math.min(rise, fall));
  }
  return best;
}

/** The line being spoken (or the last one spoken) at a moment; -1 before the first. */
export function lineAt(scene: Scene, time: number): number {
  let index = -1;
  for (let i = 0; i < scene.lines.length; i++) if (scene.lines[i].start <= time) index = i;
  return index;
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Starts fast, settles gently. */
export function easeOut(x: number): number {
  const t = 1 - clamp01(x);
  return 1 - t * t * t;
}

export function easeInOut(x: number): number {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** 75 seconds → "1:15". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
