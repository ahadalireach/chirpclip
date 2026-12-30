import type { Pcm } from '../types';

/** Writes 16-bit PCM WAV. Used for previews, tests and the command line. */
export function encodeWav(pcm: Pcm): Uint8Array {
  const channels = pcm.channels.length;
  // Channels should be the same length; when they are not, the short ones are padded with silence.
  const frames = pcm.channels.reduce((n, c) => Math.max(n, c.length), 0);
  const bytes = frames * channels * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, bytes, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, pcm.channels[c][i] || 0));
      view.setInt16(offset, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

/** Reads PCM WAV (8, 16, 24 or 32-bit integers, or 32-bit floats). Other audio files are decoded by the browser. */
export function decodeWav(data: ArrayBuffer | Uint8Array): Pcm {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
  if (bytes.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let format = 1;
  let channelCount = 0;
  let sampleRate = 0;
  let bits = 0;
  let dataAt = -1;
  let dataBytes = 0;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ') {
      format = view.getUint16(offset + 8, true);
      channelCount = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
      // WAVE_FORMAT_EXTENSIBLE keeps the real format in the sub-format field.
      if (format === 0xfffe && size >= 26) format = view.getUint16(offset + 32, true);
    } else if (id === 'data') {
      dataAt = offset + 8;
      dataBytes = Math.min(size, bytes.byteLength - dataAt);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataAt < 0 || !channelCount || !sampleRate) throw new Error('WAV file has no sound data');
  if (format !== 1 && format !== 3) throw new Error('This WAV file is compressed; only plain PCM is supported');
  const step = bits / 8;
  const frames = Math.floor(dataBytes / (step * channelCount));
  const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channelCount; c++) {
      const at = dataAt + (i * channelCount + c) * step;
      let value: number;
      if (format === 3) value = view.getFloat32(at, true);
      else if (bits === 8) value = (view.getUint8(at) - 128) / 128;
      else if (bits === 16) value = view.getInt16(at, true) / 0x8000;
      else if (bits === 24) value = ((view.getInt8(at + 2) << 16) | (view.getUint8(at + 1) << 8) | view.getUint8(at)) / 0x800000;
      else if (bits === 32) value = view.getInt32(at, true) / 0x80000000;
      else throw new Error(`WAV files with ${bits} bits per sample are not supported`);
      channels[c][i] = value;
    }
  }
  return { sampleRate, channels };
}
