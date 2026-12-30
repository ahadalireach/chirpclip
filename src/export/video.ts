import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type VideoCodec,
} from 'mediabunny';
import { drawFrame, type Assets, type Scene, type Template } from '../render';
import type { Pcm } from '../types';
import { AUDIO_BITRATE, AUDIO_RATE, frameCount, pieces, soundtrack, videoBitrate } from './plan';

/*
 * Makes the video file in the browser: every picture is drawn on a canvas and handed to the browser's own
 * encoder, the sound goes in next to it, and the result is a file in memory. Nothing is uploaded.
 * Browser only (canvas and WebCodecs).
 */

export type Container = 'mp4' | 'webm';

/**
 * H.264 is asked for a constant sharpness, not a constant number of bits: a call video stands still most of the
 * time, and still pictures then cost almost nothing. 0 is lossless, 51 is mush.
 */
export const H264_QUANTIZER = 24;

/** One way of writing the file that this browser can do. */
export interface Recipe {
  container: Container;
  video: VideoCodec;
  audio: AudioCodec;
}

export interface ExportOptions {
  scene: Scene;
  /** The clip's sound. */
  audio: Pcm;
  template: Template;
  assets: Assets;
  /** `auto`: MP4 when the browser can make one, else WebM. */
  container?: 'auto' | Container;
  /** Called after every picture with how far along it is, 0 to 1. */
  onProgress?: (done: number) => void;
  /** Abort to stop. The promise then rejects with an `AbortError`. */
  signal?: AbortSignal;
  /** For trying things out: the H.264 quality step (lower is sharper and bigger). Leave it out for the default. */
  quantizer?: number;
}

export interface ExportResult {
  blob: Blob;
  container: Container;
  mime: string;
  extension: string;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec;
  width: number;
  height: number;
  fps: number;
  frames: number;
  /** Length of the video in seconds. */
  duration: number;
  /** How long making it took, in seconds. */
  took: number;
  /** True when the browser's software encoder was used after the first try failed. */
  software: boolean;
}

/**
 * The ways this browser can write the video, best first. MP4 means H.264 with AAC, the pair every player and
 * social site takes; anything less goes to WebM, so nobody gets an MP4 that will not play somewhere.
 */
export async function recipes(width: number, height: number, fps: number, want: 'auto' | Container = 'auto'): Promise<Recipe[]> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') return [];
  const picture = (codec: VideoCodec) => ({ width, height, frameRate: fps, quality: pictureQuality(codec, width, height, fps) });
  const sound = { numberOfChannels: 1, sampleRate: AUDIO_RATE, quality: new Quality({ bitrate: AUDIO_BITRATE }) };
  const out: Recipe[] = [];
  if (want !== 'webm' && (await canEncodeVideo('avc', picture('avc'))) && (await canEncodeAudio('aac', sound))) {
    out.push({ container: 'mp4', video: 'avc', audio: 'aac' });
  }
  if (want !== 'mp4') {
    const video = await getFirstEncodableVideoCodec(['vp9', 'vp8', 'av1'], picture('vp9'));
    const audio = await getFirstEncodableAudioCodec(['opus', 'vorbis'], sound);
    if (video && audio) out.push({ container: 'webm', video, audio });
  }
  return out;
}

/** How sharp the picture should be. Where the encoder cannot hold a constant sharpness, the bitrate is used. */
function pictureQuality(codec: VideoCodec, width: number, height: number, fps: number, quantizer = H264_QUANTIZER): Quality {
  const bitrate = videoBitrate(width, height, fps);
  return codec === 'avc' ? new Quality({ quantizer, bitrate }) : new Quality({ bitrate });
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Lets the page breathe (paint, react to a click) without the one-second timer delay hidden tabs get. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

/** Makes the video. Tries the best way first and falls back, so a weak graphics driver does not end in an error. */
export async function exportVideo(options: ExportOptions): Promise<ExportResult> {
  const { scene } = options;
  const ways = await recipes(scene.width, scene.height, scene.fps, options.container ?? 'auto');
  if (!ways.length) throw new Error('This browser cannot make a video file. Use a current Chrome or Edge on a computer.');
  const sound = soundtrack(options.audio, scene.duration);
  // For MP4: the browser's first choice of encoder, then the same in software, before settling for WebM.
  const tries = ways.flatMap((recipe) => (recipe.container === 'mp4' ? [{ recipe, software: false }, { recipe, software: true }] : [{ recipe, software: false }]));
  let failure: unknown = null;
  for (const attempt of tries) {
    try {
      return await encode(options, attempt.recipe, attempt.software, sound);
    } catch (error) {
      if (isAbort(error)) throw error;
      failure = error;
      console.warn(`Export as ${attempt.recipe.container}${attempt.software ? ' (software)' : ''} failed, trying the next way.`, error);
    }
  }
  throw failure instanceof Error ? failure : new Error(String(failure));
}

async function encode(options: ExportOptions, recipe: Recipe, software: boolean, sound: Float32Array): Promise<ExportResult> {
  const { scene, template, assets, signal, onProgress } = options;
  const { width, height, fps } = scene;
  const started = performance.now();
  const stopIfAsked = () => {
    if (signal?.aborted) throw new DOMException('Export stopped', 'AbortError');
  };
  stopIfAsked();

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not open a canvas to draw the video on.');

  const format = recipe.container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat();
  const target = new BufferTarget();
  const output = new Output({ format, target });
  const video = new CanvasSource(canvas, {
    codec: recipe.video,
    quality: pictureQuality(recipe.video, width, height, fps, options.quantizer),
    keyFrameInterval: 2,
    latencyMode: 'quality',
    hardwareAcceleration: software ? 'prefer-software' : 'no-preference',
  });
  const audio = new AudioSampleSource({ codec: recipe.audio, quality: new Quality({ bitrate: AUDIO_BITRATE }) });
  output.addVideoTrack(video, { frameRate: fps });
  output.addAudioTrack(audio);

  const frames = frameCount(scene.duration, fps);
  // The sound goes in a second at a time, just ahead of the picture, so the file is written evenly.
  const seconds = pieces(sound.length, AUDIO_RATE);
  let nextSecond = 0;
  const addSound = async (until: number) => {
    while (nextSecond < seconds.length && seconds[nextSecond].start < until) {
      const { start, end } = seconds[nextSecond++];
      const sample = new AudioSample({ data: sound.subarray(start, end), format: 'f32', numberOfChannels: 1, sampleRate: AUDIO_RATE, timestamp: start / AUDIO_RATE });
      try {
        await audio.add(sample);
      } finally {
        sample.close();
      }
    }
  };

  try {
    await output.start();
    for (let i = 0; i < frames; i++) {
      stopIfAsked();
      const time = i / fps;
      drawFrame(ctx, template, scene, time, assets, width);
      await video.add(time, 1 / fps);
      await addSound((time + 1) * AUDIO_RATE);
      onProgress?.((i + 1) / frames);
      if (i % 6 === 5) await breathe();
    }
    await addSound(Infinity);
    stopIfAsked();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  }

  const buffer = target.buffer;
  if (!buffer || !buffer.byteLength) throw new Error('The video file came out empty.');
  return {
    blob: new Blob([buffer], { type: format.mimeType }),
    container: recipe.container,
    mime: format.mimeType,
    extension: format.fileExtension.replace(/^\./, ''),
    videoCodec: recipe.video,
    audioCodec: recipe.audio,
    width,
    height,
    fps,
    frames,
    duration: frames / fps,
    took: (performance.now() - started) / 1000,
    software,
  };
}
