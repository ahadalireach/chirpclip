/** Who is talking. A call has two sides: the voice agent and the person it talks to. */
export type Speaker = 'agent' | 'caller';

/** Why a word is hidden. `manual` means a person chose it. */
export type BleepReason = 'number' | 'email' | 'name' | 'spelled' | 'address' | 'date' | 'manual';

/** One spoken word and where it sits in the recording, in seconds. */
export interface Word {
  /** As shown in captions, with its punctuation ("Friday?"). */
  text: string;
  start: number;
  end: number;
  speaker: Speaker;
  /** Hidden in sound and in captions. */
  bleep?: boolean;
  reason?: BleepReason;
  /** A person set `bleep` by hand, so automatic checks leave it alone. */
  touched?: boolean;
}

/** A run of words from one speaker, shown as one caption bubble. */
export interface Line {
  speaker: Speaker;
  words: Word[];
  start: number;
  end: number;
}

/** Decoded sound: one array per channel, samples from -1 to 1. */
export interface Pcm {
  sampleRate: number;
  channels: Float32Array[];
}

/** A stretch of time in seconds. */
export interface Span {
  start: number;
  end: number;
}
