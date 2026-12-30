import { inspectChannels } from '../audio/channels';
import { durationOf, toMono } from '../audio/pcm';
import { finishClip, mixClip, type Clip, type ClipMix, type Cover } from '../clip/build';
import { markPrivate } from '../privacy/detect';
import { buildScene, DEFAULT_BRAND, type Brand, type Format, type Scene } from '../render/scene';
import { tellApart } from '../speakers/apart';
import { toLines } from '../transcript/lines';
import { spreadWords } from '../transcript/words';
import type { Line, Pcm, Span, Speaker, Word } from '../types';

/*
 * Everything the app knows about one recording, and every change a person can make to it.
 * Plain data in, plain data out: the screens only call these and draw the result. No browser needed.
 */

export interface Project {
  /** For the file name of the video. */
  name: string;
  pcm: Pcm;
  duration: number;
  /** `split`: one speaker per channel. `mixed`: everyone on one channel. */
  kind: 'split' | 'mixed';
  /** For `split`: the channel the agent is on. */
  agentChannel: number;
  /** Where someone talks: per channel for `split`, one list otherwise. */
  speech: Span[][];
  /** Every word, in recording time and in order, with what is hidden. Empty until the words are known. */
  words: Word[];
  /** False when the app could not tell the two voices apart and only guessed. */
  sureOfSpeakers: boolean;
}

export interface Settings {
  /** The stretch of the recording to use. Null: all of it. */
  range: Span | null;
  pauses: 'keep' | 'natural' | 'tight';
  format: Format;
  /** A look's id. */
  template: string;
  brand: Brand;
  watermark: boolean;
  /** The other side's face: a plain figure, or a mascot of its own. Never a real face. */
  callerFace: 'figure' | 'mascot';
  /** What is heard where a private word was. */
  cover: Cover;
}

export const DEFAULT_SETTINGS: Settings = { range: null, pauses: 'natural', format: 'vertical', template: 'night', brand: { ...DEFAULT_BRAND }, watermark: true, callerFace: 'figure', cover: 'tone' };

/** A file name as a readable name: "bright-smile_call 01.mp3" → "bright smile call 01". */
export function nameFrom(file: string): string {
  const base = file.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{1,5}$/i, '');
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim() || 'call';
}

/** Looks at a decoded recording: how long, and whether the speakers are on separate channels. */
export function openRecording(pcm: Pcm, fileName: string): Project {
  const report = inspectChannels(pcm);
  return { name: nameFrom(fileName), pcm, duration: durationOf(pcm), kind: report.kind, agentChannel: report.first, speech: report.speech, words: [], sureOfSpeakers: report.kind === 'split' };
}

/**
 * Takes the words a speech model heard (or the ones that came with the sample).
 * With everyone on one channel the speakers are told apart by their voices first. Then private words are marked.
 */
export function withWords(project: Project, words: Word[], speakersKnown = project.kind === 'split'): Project {
  const ordered = [...words].sort((a, b) => a.start - b.start || a.end - b.end);
  if (speakersKnown) return { ...project, words: markPrivate(ordered), sureOfSpeakers: true };
  const apart = tellApart(toMono(project.pcm), project.pcm.sampleRate, ordered);
  return { ...project, words: markPrivate(apart.words), sureOfSpeakers: apart.confident };
}

/** The words as caption lines, each word with its place in `project.words`. */
export function linesOf(project: Project): { line: Line; indexes: number[] }[] {
  const place = new Map<Word, number>();
  project.words.forEach((word, i) => place.set(word, i));
  return toLines(project.words).map((line) => ({ line, indexes: line.words.map((word) => place.get(word) ?? -1) }));
}

/** Hides a word that shows, shows a word that is hidden. The choice sticks: automatic rules leave it alone from then on. */
export function toggleWord(project: Project, index: number): Project {
  const word = project.words[index];
  if (!word) return project;
  const words = project.words.slice();
  const hide = !word.bleep;
  words[index] = { ...word, bleep: hide, reason: hide ? 'manual' : undefined, touched: true };
  if (!hide) delete words[index].reason;
  return { ...project, words };
}

/**
 * Replaces the text of the words at `indexes` (one caption line). The same number of words keeps every
 * word's time; a different number spreads the new words over the line's time.
 */
export function editLine(project: Project, indexes: number[], text: string): Project {
  const old = indexes.map((i) => project.words[i]).filter(Boolean);
  if (!old.length) return project;
  const pieces = text.trim().split(/\s+/).filter(Boolean);
  if (pieces.join(' ') === old.map((w) => w.text).join(' ')) return project;
  let fresh: Word[];
  if (pieces.length === old.length) fresh = old.map((word, i) => (word.text === pieces[i] ? word : { ...word, text: pieces[i] }));
  else fresh = spreadWords(pieces.join(' '), old[0].start, old[old.length - 1].end, old[0].speaker);
  const gone = new Set(indexes);
  const rest = project.words.filter((_, i) => !gone.has(i));
  const words = [...rest, ...fresh].sort((a, b) => a.start - b.start || a.end - b.end);
  return { ...project, words: markPrivate(words) };
}

/** Gives one caption line to the other speaker. Only for recordings with everyone on one channel: with separate channels the channel decides. */
export function flipLine(project: Project, indexes: number[]): Project {
  if (project.kind === 'split') return project;
  const chosen = new Set(indexes);
  const words = project.words.map((word, i) => (chosen.has(i) ? { ...word, speaker: other(word.speaker) } : word));
  return { ...project, words: markPrivate(words) };
}

/** Agent and caller change places everywhere. */
export function swapSides(project: Project): Project {
  const words = markPrivate(project.words.map((word) => ({ ...word, speaker: other(word.speaker) })));
  return { ...project, words, agentChannel: project.kind === 'split' ? (project.agentChannel === 0 ? 1 : 0) : project.agentChannel };
}

function other(speaker: Speaker): Speaker {
  return speaker === 'agent' ? 'caller' : 'agent';
}

/** The stretch from the start of one caption line to the end of another, with a little air around it. */
export function rangeOver(project: Project, from: Line, to: Line, air = 0.3): Span {
  const start = Math.max(0, Math.min(from.start, to.start) - air);
  const end = Math.min(project.duration, Math.max(from.end, to.end) + air);
  return { start, end };
}

/** How many words are hidden, and how many of those a rule found (the rest were chosen by hand). */
export function hiddenCount(project: Project): { hidden: number; found: number } {
  const hidden = project.words.filter((w) => w.bleep);
  return { hidden: hidden.length, found: hidden.filter((w) => w.reason !== 'manual').length };
}

/**
 * The cut and mixed sound of the clip, before any word is hidden. This is the slow part (it goes through every
 * sample of the recording), so it is only redone when the recording, the chosen part or the pauses change.
 */
export function mixFor(project: Pick<Project, 'pcm' | 'kind' | 'agentChannel' | 'speech'>, settings: Pick<Settings, 'range' | 'pauses'>): ClipMix {
  return mixClip({ pcm: project.pcm, split: project.kind === 'split', agentChannel: project.agentChannel, speech: project.speech.flat() }, { from: settings.range?.start, to: settings.range?.end, pauses: settings.pauses });
}

/** The clip from its mixed sound and the words as they are now. Quick: redone on every change to a word. */
export function clipFrom(mix: ClipMix, project: Pick<Project, 'kind' | 'agentChannel' | 'speech' | 'words'>, cover: Cover = 'tone'): Clip {
  const speechBy = project.kind === 'split' ? { agent: project.speech[project.agentChannel] ?? [], caller: project.speech[project.agentChannel === 0 ? 1 : 0] ?? [] } : undefined;
  return finishClip(mix, { words: project.words, speech: project.speech.flat(), speechBy }, cover);
}

/** The sound and the words of the clip, in one go. */
export function cutClip(project: Project, settings: Pick<Settings, 'range' | 'pauses'> & Partial<Pick<Settings, 'cover'>>): Clip {
  return clipFrom(mixFor(project, settings), project, settings.cover);
}

/** The scene for the picture of a clip. Quick: redone on every change to the look. */
export function sceneFor(clip: Clip, settings: Pick<Settings, 'format' | 'brand' | 'watermark'>): Scene {
  return buildScene(clip, { format: settings.format, brand: settings.brand, watermark: settings.watermark });
}

/** The clip and the scene for the picture, from the recording and what the person chose. */
export function makeClip(project: Project, settings: Settings): { clip: Clip; scene: Scene } {
  const clip = cutClip(project, settings);
  return { clip, scene: sceneFor(clip, settings) };
}
