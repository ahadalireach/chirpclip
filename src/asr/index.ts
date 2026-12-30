import type { TimedChunk } from '../transcript/words';
import type { Pcm, Span, Speaker, Word } from '../types';
import { fitToSpeech, inOrder, pieces, progressOf, wordsOf, type Piece } from './plan';
import { MODELS, type Model } from './models';
import type { Reply, Request } from './worker';

/*
 * Speech to text in the browser. `Listener` owns the worker with the speech model; `transcribe` runs a whole
 * recording through it, each speaker's channel on its own when the recording keeps them apart.
 * Browser only.
 */

export { MODELS, type Model } from './models';

export interface Loaded {
  model: string;
  device: string;
  threads: number;
}

export class Listener {
  private worker: Worker;
  private nextId = 1;
  /** What the model returned, untouched, for each go. For checks and for looking into mistakes. */
  readonly raw: { speaker: Speaker; piece: Piece; chunks: TimedChunk[] }[] = [];
  private waiting = new Map<number, { onPiece: (index: number, chunks: TimedChunk[]) => void; resolve: () => void; reject: (error: Error) => void }>();
  private loading: { resolve: (loaded: Loaded) => void; reject: (error: Error) => void; onProgress?: (done: number) => void } | null = null;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<Reply>) => this.receive(event.data);
    this.worker.onerror = (event) => this.fail(new Error(event.message || 'The speech worker stopped.'));
  }

  private receive(reply: Reply): void {
    if (reply.type === 'download') this.loading?.onProgress?.(reply.total ? reply.loaded / reply.total : 0);
    else if (reply.type === 'ready') {
      this.loading?.resolve({ model: reply.model, device: reply.device, threads: reply.threads });
      this.loading = null;
    } else if (reply.type === 'piece') this.waiting.get(reply.id)?.onPiece(reply.index, reply.chunks);
    else if (reply.type === 'done') {
      this.waiting.get(reply.id)?.resolve();
      this.waiting.delete(reply.id);
    } else if (reply.type === 'error') {
      const error = new Error(reply.message);
      if (reply.id === null) {
        this.loading?.reject(error);
        this.loading = null;
      } else {
        this.waiting.get(reply.id)?.reject(error);
        this.waiting.delete(reply.id);
      }
    }
  }

  private fail(error: Error): void {
    this.loading?.reject(error);
    this.loading = null;
    for (const job of this.waiting.values()) job.reject(error);
    this.waiting.clear();
  }

  private send(request: Request, transfer: Transferable[] = []): void {
    this.worker.postMessage(request, transfer);
  }

  /** Fetches the model (the first time) and gets it ready. `onProgress` follows the download, 0 to 1. */
  load(model: Model = MODELS[0], options: { device?: 'wasm' | 'webgpu'; onProgress?: (done: number) => void } = {}): Promise<Loaded> {
    return new Promise((resolve, reject) => {
      this.loading = { resolve, reject, onProgress: options.onProgress };
      this.send({ type: 'load', model: model.id, device: options.device ?? 'wasm', language: model.language });
    });
  }

  /** The words of one channel, in recording time. `onProgress` follows the speech already done, 0 to 1. */
  async channel(samples: Float32Array, rate: number, speech: Span[], speaker: Speaker, onProgress?: (done: number) => void): Promise<Word[]> {
    const total = samples.length / rate;
    const parts = pieces(speech, total);
    if (!parts.length) return [];
    const id = this.nextId++;
    const words: Word[][] = [];
    const finished: Piece[] = [];
    await new Promise<void>((resolve, reject) => {
      this.waiting.set(id, {
        onPiece: (index, chunks) => {
          this.raw.push({ speaker, piece: parts[index], chunks });
          words[index] = wordsOf(chunks, parts[index], speaker);
          finished.push(parts[index]);
          onProgress?.(progressOf(finished, parts));
        },
        resolve,
        reject,
      });
      // The worker gets its own copy, so the recording stays usable here.
      const copy = samples.slice();
      this.send({ type: 'run', id, samples: copy, rate, pieces: parts }, [copy.buffer]);
    });
    return fitToSpeech(words.flat(), speech);
  }

  /** Stops the worker and frees the model. */
  close(): void {
    this.fail(new Error('Stopped.'));
    this.worker.terminate();
  }
}

/** What is known about the recording before any words are. */
export interface Heard {
  pcm: Pcm;
  /** One speaker per channel? */
  split: boolean;
  /** For `split`: the channel the agent is on. */
  agentChannel: number;
  /** Where someone talks: per channel for `split`, one list otherwise. */
  speech: Span[][];
}

/**
 * Every word of the recording. With one speaker per channel, each side is heard on its own, so who said
 * what is certain. With everyone on one channel all words come back as the agent's; telling the speakers
 * apart is a separate step.
 */
export async function transcribe(listener: Listener, heard: Heard, onProgress?: (done: number) => void): Promise<Word[]> {
  const { pcm } = heard;
  if (heard.split && pcm.channels.length >= 2) {
    const other = heard.agentChannel === 0 ? 1 : 0;
    const share = [0, 0];
    const report = (index: number) => (done: number) => {
      share[index] = done;
      onProgress?.((share[0] + share[1]) / 2);
    };
    const agent = await listener.channel(pcm.channels[heard.agentChannel], pcm.sampleRate, heard.speech[heard.agentChannel] ?? [], 'agent', report(0));
    const caller = await listener.channel(pcm.channels[other], pcm.sampleRate, heard.speech[other] ?? [], 'caller', report(1));
    return inOrder(agent, caller);
  }
  const length = pcm.channels.length ? pcm.channels[0].length : 0;
  const mono = new Float32Array(length);
  for (const channel of pcm.channels) for (let i = 0; i < length; i++) mono[i] += channel[i] / pcm.channels.length;
  return listener.channel(mono, pcm.sampleRate, heard.speech[0] ?? [], 'agent', onProgress);
}
