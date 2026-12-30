// A page for looking at single frames and trying the export while working. Not part of the shipped site.
// /preview.html?template=night&format=vertical&t=12.5&headline=...&cta=...
// The browser checks in e2e/ drive it through window.chirp.
import { Listener, MODELS, transcribe } from '../src/asr';
import { inspectChannels } from '../src/audio/channels';
import { buildClip } from '../src/clip/build';
import { fileName } from '../src/export/plan';
import { exportVideo, type Container, type ExportResult } from '../src/export/video';
import { bleepSpans, markPrivate } from '../src/privacy/detect';
import { buildScene, drawFrame, loadMascot, lookFor, templateById, type Assets, type Format } from '../src/render';
import { loadFonts } from '../src/render/fonts';
import type { Pcm, Word } from '../src/types';

const query = new URLSearchParams(location.search);
const note = document.getElementById('note')!;
const canvas = document.getElementById('frame') as HTMLCanvasElement;

async function main(): Promise<void> {
  const [audio, call] = await Promise.all([
    fetch('/sample/call.mp3').then((r) => r.arrayBuffer()),
    fetch('/sample/call.json').then((r) => r.json() as Promise<{ business: string; agentName: string; agentChannel: number; words: [string, number, number, number][] }>),
  ]);
  const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(audio);
  const pcm: Pcm = { sampleRate: decoded.sampleRate, channels: Array.from({ length: decoded.numberOfChannels }, (_, c) => decoded.getChannelData(c)) };
  const report = inspectChannels(pcm);
  const words: Word[] = markPrivate(call.words.map(([text, start, end, who]) => ({ text, start, end, speaker: who === 0 ? 'agent' : 'caller' })));
  const pauses = (query.get('pauses') ?? 'natural') as 'keep' | 'natural' | 'tight';
  const split = report.kind === 'split';
  const speechBy = split ? { agent: report.speech[call.agentChannel] ?? [], caller: report.speech[call.agentChannel === 0 ? 1 : 0] ?? [] } : undefined;
  const clip = buildClip({ pcm, split, agentChannel: call.agentChannel, words, speech: report.speech.flat(), speechBy }, { pauses });
  const scene = buildScene(clip, {
    format: (query.get('format') ?? 'vertical') as Format,
    watermark: query.get('watermark') !== '0',
    brand: {
      name: query.get('name') ?? call.business,
      tagline: query.get('tagline') ?? 'Voice agent demo',
      agentName: query.get('agent') ?? call.agentName,
      accent: query.get('accent') ?? undefined,
      headline: query.get('headline') ?? '',
      cta: query.get('cta') ?? '',
    },
  });
  await loadFonts();
  const assets: Assets = { agent: await loadMascot(lookFor(scene.brand.agentName)), mark: await loadMascot({ shape: 'square', accessory: 'antenna', face: 'button' }, 128), logo: null };
  const template = templateById(query.get('template') ?? 'night');
  const scale = Number(query.get('scale') ?? 1);
  canvas.width = Math.round(scene.width * scale);
  canvas.height = Math.round(scene.height * scale);
  const ctx = canvas.getContext('2d')!;
  const render = (time: number) => {
    drawFrame(ctx, template, scene, time, assets, canvas.width);
    note.textContent = `${template.name} · ${scene.format} · ${time.toFixed(2)} s of ${scene.duration.toFixed(2)} s`;
  };
  render(Number(query.get('t') ?? 0));
  let made: ExportResult | null = null;
  let stopper: AbortController | null = null;
  Object.assign(window, {
    chirp: {
      duration: scene.duration,
      talk: scene.talk,
      lines: scene.lines.length,
      split: report.kind,
      hidden: clip.words.filter((w) => w.bleep).map((w) => w.text),
      /** Where the private words are in the recording, before pauses are shortened. */
      hiddenTimes: words.filter((w) => w.bleep).map((w) => [w.start, w.end]),
      bleeps: clip.bleeps,
      fps: scene.fps,
      progress: 0,
      png: (time: number) => {
        render(time);
        return canvas.toDataURL('image/png');
      },
      /** Makes the video and keeps it for `save`. Returns the facts about it, without the file itself. */
      export: async (container: 'auto' | Container = 'auto', quantizer?: number) => {
        stopper = new AbortController();
        (window as unknown as { chirp: { progress: number } }).chirp.progress = 0;
        const result = await exportVideo({
          scene,
          audio: clip.audio,
          template,
          assets,
          container,
          quantizer,
          signal: stopper.signal,
          onProgress: (done) => {
            (window as unknown as { chirp: { progress: number } }).chirp.progress = done;
            note.textContent = `Making the video: ${Math.round(done * 100)}%`;
          },
        });
        made = result;
        const { blob, ...facts } = result;
        note.textContent = `Made ${facts.container} in ${facts.took.toFixed(1)} s, ${(blob.size / 1e6).toFixed(1)} MB`;
        return { ...facts, size: blob.size, name: fileName(scene.brand.name, scene.format, facts.extension) };
      },
      cancel: () => stopper?.abort(),
      models: MODELS.map((model) => model.id),
      isolated: crossOriginIsolated,
      /** Listens to the sample call with the speech model and returns the words it heard, with what would be hidden. */
      transcribe: async (model = 0, device: 'wasm' | 'webgpu' = 'wasm') => {
        const listener = new Listener();
        const state = (window as unknown as { chirp: { progress: number } }).chirp;
        try {
          state.progress = 0;
          const began = performance.now();
          const loaded = await listener.load(MODELS[model], {
            device,
            onProgress: (done) => {
              note.textContent = `Fetching the speech model: ${Math.round(done * 100)}%`;
            },
          });
          const ready = performance.now();
          const heard = await transcribe(listener, { pcm, split, agentChannel: call.agentChannel, speech: report.speech }, (done) => {
            state.progress = done;
            note.textContent = `Listening: ${Math.round(done * 100)}%`;
          });
          const took = (performance.now() - ready) / 1000;
          const judged = markPrivate(heard);
          const marked = judged.filter((w) => w.bleep);
          // Where the tone would play, in recording time.
          const tones = bleepSpans(judged, { speech: speechBy ?? report.speech.flat() });
          note.textContent = `Heard ${heard.length} words in ${took.toFixed(1)} s`;
          return { ...loaded, isolated: crossOriginIsolated, loadTook: (ready - began) / 1000, took, words: heard, raw: listener.raw, hidden: marked.map((w) => w.text), hiddenTimes: marked.map((w) => [w.start, w.end]), tones: tones.map((s) => [s.start, s.end]) };
        } finally {
          listener.close();
        }
      },
      /** Hands the last video to the browser as a download. */
      save: () => {
        if (!made) throw new Error('Nothing has been made yet.');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(made.blob);
        link.download = fileName(scene.brand.name, scene.format, made.extension);
        document.body.append(link);
        link.click();
        link.remove();
        const address = link.href;
        setTimeout(() => URL.revokeObjectURL(address), 60_000);
      },
    },
  });
  document.body.dataset.ready = '1';
}

main().catch((error) => {
  note.textContent = String(error);
  document.body.dataset.ready = 'error';
  console.error(error);
});
