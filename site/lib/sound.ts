import type { Pcm } from '../../src/types';

/** A sound file's bytes as plain samples, at most two channels. Throws when the bytes are not sound. */
export async function decode(data: ArrayBuffer): Promise<Pcm> {
  const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(data);
  return { sampleRate: decoded.sampleRate, channels: Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, c) => decoded.getChannelData(c)) };
}
