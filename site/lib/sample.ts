import { openRecording, withWords, type Project } from '../../src/app/project';
import type { Word } from '../../src/types';
import { decode } from './sound';

export interface Sample {
  business: string;
  agentName: string;
  /** The made-up call, opened and with its words: nothing to download, nothing to listen to. */
  project: Project;
}

interface SampleFile {
  business: string;
  agentName: string;
  agentChannel: number;
  words: [string, number, number, number][];
}

let pending: Promise<Sample> | null = null;

/** The sample call. Fetched once: the start screen plays it, and "Try the sample call" opens the same one. */
export function loadSample(): Promise<Sample> {
  pending ??= fetchSample().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

async function fetchSample(): Promise<Sample> {
  const [file, data] = await Promise.all([fetch('/sample/call.json').then((r) => r.json() as Promise<SampleFile>), fetch('/sample/call.mp3').then((r) => r.arrayBuffer())]);
  const opened = { ...openRecording(await decode(data), file.business), agentChannel: file.agentChannel };
  const words: Word[] = file.words.map(([text, start, end, who]) => ({ text, start, end, speaker: who === 0 ? 'agent' : 'caller' }));
  return { business: file.business, agentName: file.agentName, project: withWords(opened, words, true) };
}
