/// <reference lib="webworker" />
import { env, pipeline } from '@huggingface/transformers';
import { resample } from '../audio/pcm';
import type { TimedChunk } from '../transcript/words';
import { ASR_RATE, join, type Piece } from './plan';

/*
 * The speech model runs here, off the page's main thread, so the page stays smooth while it works.
 * The model is fetched once and then kept by the browser; the audio never leaves this computer.
 */

export interface LoadRequest {
  type: 'load';
  model: string;
  device: 'wasm' | 'webgpu';
  /** For models that know several languages: the one being spoken. Leave out for English-only models. */
  language?: string;
}
export interface RunRequest {
  type: 'run';
  id: number;
  /** One channel of the recording. */
  samples: Float32Array;
  rate: number;
  /** What to transcribe: stretches of the recording, packed into goes for the model. */
  pieces: Piece[];
}
export type Request = LoadRequest | RunRequest;

export type Reply =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready'; model: string; device: string; threads: number }
  | { type: 'piece'; id: number; index: number; chunks: TimedChunk[] }
  | { type: 'done'; id: number }
  | { type: 'error'; id: number | null; message: string };

// Models come from the model hub, never from this site's own address.
env.allowLocalModels = false;

type Transcriber = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string; chunks?: TimedChunk[] }>;
let transcriber: Transcriber | null = null;
let language: string | undefined;

/*
 * Version 4.4.0 of the speech library gives every token the time of the token after it, so each word comes
 * back with the time its own sound ends as its start (measured on the sample call: starts about 0.3 s late,
 * and the last word of a sentence lands in the pause after it). The times are moved one place here.
 * The browser check e2e/asr.mjs measures word times against the truth: if a later version of the library
 * puts this right, that check fails and this function goes.
 */
function alignTokenTimes(model: unknown): boolean {
  const whisper = model as { _extract_token_timestamps?: (...args: unknown[]) => { dims: number[]; data: Float32Array } };
  const original = whisper._extract_token_timestamps;
  if (typeof original !== 'function') return false;
  whisper._extract_token_timestamps = function (this: unknown, ...args: unknown[]) {
    const times = original.apply(this, args);
    const [rows, columns] = times.dims;
    for (let row = 0; row < rows; row++) {
      times.data.copyWithin(row * columns + 1, row * columns, (row + 1) * columns - 1);
      times.data[row * columns] = 0;
    }
    return times;
  };
  return true;
}

const post = (reply: Reply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply);

async function load(request: LoadRequest): Promise<void> {
  // Several files download side by side; the bar shows their sum.
  const files = new Map<string, { loaded: number; total: number }>();
  const made = await pipeline('automatic-speech-recognition', request.model, {
    device: request.device,
    dtype: request.device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback: (event: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (event.status !== 'progress' || !event.file || !event.total) return;
      files.set(event.file, { loaded: event.loaded ?? 0, total: event.total });
      let loaded = 0;
      let total = 0;
      for (const file of files.values()) {
        loaded += file.loaded;
        total += file.total;
      }
      post({ type: 'download', loaded, total });
    },
  });
  alignTokenTimes((made as unknown as { model: unknown }).model);
  transcriber = made as unknown as Transcriber;
  language = request.language;
  const threads = (env.backends.onnx as { wasm?: { numThreads?: number } }).wasm?.numThreads ?? 0;
  post({ type: 'ready', model: request.model, device: request.device, threads: threads || (self.crossOriginIsolated ? navigator.hardwareConcurrency : 1) });
}

async function run(request: RunRequest): Promise<void> {
  if (!transcriber) throw new Error('The speech model is not loaded yet.');
  const samples = resample(request.samples, request.rate, ASR_RATE);
  for (const [index, piece] of request.pieces.entries()) {
    const audio = join(samples, piece);
    // Too short to hold a word: skip, do not let the model guess.
    if (audio.length < ASR_RATE * 0.12) {
      post({ type: 'piece', id: request.id, index, chunks: [] });
      continue;
    }
    const options: Record<string, unknown> = { return_timestamps: 'word' };
    if (language) {
      options.language = language;
      options.task = 'transcribe';
    }
    const result = await transcriber(audio, options);
    post({ type: 'piece', id: request.id, index, chunks: result.chunks ?? [] });
  }
  post({ type: 'done', id: request.id });
}

self.onmessage = (event: MessageEvent<Request>) => {
  const request = event.data;
  const work = request.type === 'load' ? load(request) : run(request);
  work.catch((error: unknown) => post({ type: 'error', id: request.type === 'run' ? request.id : null, message: error instanceof Error ? error.message : String(error) }));
};
