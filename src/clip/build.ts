import { applyBleeps } from '../audio/bleep';
import { envelope, type Envelope } from '../audio/pcm';
import { mergeSpans } from '../audio/silence';
import { bleepSpans } from '../privacy/detect';
import { toLines } from '../transcript/lines';
import type { Line, Pcm, Span, Speaker, Word } from '../types';
import { PAUSES, cutPcm, jumps, mapSpans, mapWords, planCut, type Cut } from './timeline';

/*
 * Turns a recording and its words into a clip: the chosen stretch, pauses shortened, both voices at a
 * similar loudness, private words covered by a tone, and the numbers the picture needs.
 * No browser needed, so the whole thing is tested in Node.
 */

/** What is known about the recording. */
export interface ClipSource {
  pcm: Pcm;
  /** One speaker per channel? Then `agentChannel` says which channel the agent is on. */
  split: boolean;
  agentChannel: number;
  /** Every word of the recording, in recording time. */
  words: Word[];
  /** Where anyone talks, in recording time. */
  speech: Span[];
  /** Where each speaker talks, when the recording keeps them apart. Makes hiding private words safe against word times that are off. */
  speechBy?: Partial<Record<Speaker, Span[]>>;
}

/** What the person chose. */
export interface ClipChoices {
  /** The stretch of the recording to use, in seconds. Default: all of it. */
  from?: number;
  to?: number;
  /** `keep`: the recording as it is. `natural`: only long waits shortened. `tight`: every gap shortened. */
  pauses?: 'keep' | 'natural' | 'tight';
  /** Bring both voices to a similar loudness. Default: yes. */
  balance?: boolean;
}

export interface Clip {
  /** One channel: both voices mixed, private words replaced by a tone. Same sample rate as the recording. */
  audio: Pcm;
  /** The words in the clip, in clip time. */
  words: Word[];
  lines: Line[];
  /** How loud each speaker is over the clip, for faces and waveforms. */
  levels: Record<Speaker, Envelope>;
  /** Where the tone plays, in clip time. */
  bleeps: Span[];
  /** Where time was taken out, in clip time. */
  jumps: { at: number; removed: number }[];
  /** Length in seconds. */
  duration: number;
  cut: Cut;
}

/** Speech this far below full scale (RMS) is what each voice is brought to. */
const TARGET_RMS = 0.1;
/** Never turn a voice up by more than this (20 dB), so a silent channel's hiss is not turned into noise. */
const MAX_GAIN = 10;
const PEAK = 0.89;

/**
 * The cut and mixed sound of a clip, before any word is hidden. Making it goes through every sample of the
 * recording, so it is kept: hiding or showing a word afterwards only needs `finishClip`, which is quick.
 */
export interface ClipMix {
  cut: Cut;
  rate: number;
  /** Both voices mixed, at a similar loudness, nothing hidden yet. Never changed once made. */
  mono: Float32Array;
  /** Loudness per speaker, when each has a channel. */
  levels: Record<Speaker, Envelope> | null;
  /** Loudness of the mix, when everyone is on one channel: who is loud when then follows from the words. */
  all: Envelope | null;
}

export function buildClip(source: ClipSource, choices: ClipChoices = {}): Clip {
  return finishClip(mixClip(source, choices), source);
}

/** The slow half: the chosen stretch, pauses shortened, both voices at a similar loudness, mixed to one channel. */
export function mixClip(source: Pick<ClipSource, 'pcm' | 'split' | 'agentChannel' | 'speech'>, choices: ClipChoices = {}): ClipMix {
  const { pauses = 'natural', balance = true } = choices;
  const total = source.pcm.channels.length ? source.pcm.channels[0].length / source.pcm.sampleRate : 0;
  const cut = planCut(source.speech, total, {
    from: choices.from,
    to: choices.to,
    trimSilence: pauses !== 'keep',
    ...(pauses === 'tight' ? PAUSES.tight : PAUSES.natural),
  });
  const rate = source.pcm.sampleRate;
  const pieces = cutPcm(source.pcm, cut);
  const length = pieces.channels.length ? pieces.channels[0].length : 0;

  const speechInClip = mapSpans(cut, source.speech);

  // Loudness: each voice on its own when the channels are split, otherwise the mix as a whole.
  const split = source.split && pieces.channels.length >= 2;
  const mono = new Float32Array(length);
  const voices: Float32Array[] = [];
  if (split) {
    for (const channel of pieces.channels.slice(0, 2)) {
      const gain = balance ? gainFor(channel, rate, speechInClip) : 1;
      const voice = new Float32Array(length);
      for (let i = 0; i < length; i++) voice[i] = channel[i] * gain;
      voices.push(voice);
      for (let i = 0; i < length; i++) mono[i] += voice[i];
    }
  } else {
    const count = Math.max(1, pieces.channels.length);
    for (const channel of pieces.channels) for (let i = 0; i < length; i++) mono[i] += channel[i] / count;
    const gain = balance ? gainFor(mono, rate, speechInClip) : 1;
    for (let i = 0; i < length; i++) mono[i] *= gain;
  }
  limit(mono);

  if (split) {
    const agent = source.agentChannel === 1 ? 1 : 0;
    return { cut, rate, mono, levels: { agent: envelope(voices[agent], rate), caller: envelope(voices[1 - agent], rate) }, all: null };
  }
  return { cut, rate, mono, levels: null, all: envelope(mono, rate) };
}

/** What is heard where a private word was: a soft tone, or nothing at all. */
export type Cover = 'tone' | 'silence';

/** The quick half: the words in clip time, the tone (or silence) over the private ones, and who is loud when. */
export function finishClip(mix: ClipMix, source: Pick<ClipSource, 'words' | 'speech' | 'speechBy'>, cover: Cover = 'tone'): Clip {
  const { cut, rate } = mix;
  const words = mapWords(cut, source.words);
  // The tone covers every part of a private word that is in the clip, even when the word itself was cut in half
  // by the edge of the chosen stretch and so has no caption.
  const bleeps = mergeSpans(mapSpans(cut, bleepSpans(source.words, { speech: source.speechBy ?? source.speech }))).map((s) => ({ start: Math.max(0, s.start), end: Math.min(cut.duration, s.end) }));
  // A copy with the tone in it: the mix itself stays as it is, for the next change.
  const audio = applyBleeps({ sampleRate: rate, channels: [mix.mono] }, bleeps, cover === 'silence' ? { level: 0 } : {});
  // One channel for everyone: each speaker gets the loudness of the moments their words are spoken.
  const levels = mix.levels ?? { agent: gate(mix.all!, words, 'agent'), caller: gate(mix.all!, words, 'caller') };
  return { audio, words, lines: toLines(words), levels, bleeps, jumps: jumps(cut), duration: cut.duration, cut };
}

/** The gain that brings the speech in `samples` to the target loudness without clipping. */
function gainFor(samples: Float32Array, rate: number, speech: Span[]): number {
  let sum = 0;
  let count = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-4) return 1;
  // Only the loud parts count, so long silences don't make a voice look quieter than it is.
  const floor = peak * 0.05;
  const spans = speech.length ? speech : [{ start: 0, end: samples.length / rate }];
  for (const span of spans) {
    const from = Math.max(0, Math.floor(span.start * rate));
    const to = Math.min(samples.length, Math.ceil(span.end * rate));
    for (let i = from; i < to; i++) {
      const a = Math.abs(samples[i]);
      if (a >= floor) {
        sum += a * a;
        count++;
      }
    }
  }
  if (!count) return 1;
  const rms = Math.sqrt(sum / count);
  return Math.min(MAX_GAIN, TARGET_RMS / rms, PEAK / peak);
}

/** Turns the whole mix down when adding the voices went over full scale. */
function limit(samples: Float32Array): void {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  if (peak <= PEAK) return;
  const gain = PEAK / peak;
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
}

/** The loudness of the moments one speaker talks; nothing elsewhere. */
function gate(all: Envelope, words: Word[], speaker: Speaker): Envelope {
  const values = new Float32Array(all.values.length);
  for (const word of words) {
    if (word.speaker !== speaker) continue;
    const from = Math.max(0, Math.floor((word.start - 0.08) / all.hop));
    const to = Math.min(values.length, Math.ceil((word.end + 0.12) / all.hop));
    for (let i = from; i < to; i++) values[i] = all.values[i];
  }
  return { hop: all.hop, values };
}
