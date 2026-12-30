import { ArrowRight, BadgeCheck, Check, Download, TriangleAlert, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { KIT_KEY, packKit, unpackKit, type Kit } from '../src/app/kit';
import { clipFrom, DEFAULT_SETTINGS, mixFor, openRecording, sceneFor, withWords, type Project, type Settings } from '../src/app/project';
import type { Listener } from '../src/asr';
import { MODELS } from '../src/asr/models';
import { fileName } from '../src/export/plan';
import type { ExportResult } from '../src/export/video';
import { PRODUCT } from '../src/product';
import { clock, DEFAULT_BRAND, FORMATS, loadMascot, lookFor, TEMPLATES, templateById, type Assets, type Brand } from '../src/render';
import { loadFonts } from '../src/render/fonts';
import type { Pcm } from '../src/types';
import { ProDialog } from '@/components/ProDialog';
import { TopBar } from '@/components/TopBar';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { usePro } from '@/lib/pro';
import { registerAgentTools } from '@/lib/agent-tools';
import { LONGEST } from '@/lib/page-text';
import { loadSample } from '@/lib/sample';
import { decode } from '@/lib/sound';
import { Player } from './Player';
import { About } from './screens/About';
import { Look, type Peek } from './screens/Look';
import { Start } from './screens/Start';
import { Words } from './screens/Words';
import { Working, type Busy } from './screens/Working';

/** How many changes to the words can be taken back. */
const UNDO_STEPS = 50;


const ONE_STEP = ['Open the recording'];
const ALL_STEPS = ['Open the recording', 'Get the speech model', 'Listen to the call'];

interface Made {
  url: string;
  name: string;
  megabytes: number;
  result: ExportResult;
}

/** What was set up on an earlier visit. Storage can be switched off in a browser: then there is simply nothing. */
function readKit(): Partial<Kit> {
  try {
    return unpackKit(localStorage.getItem(KIT_KEY), TEMPLATES.map((t) => t.id));
  } catch {
    return {};
  }
}

/** A picked picture made small (a PNG of at most 256 px unless told otherwise), so it fits in the browser's storage. */
async function shrinkPicture(file: File, most = 256, type = 'image/png'): Promise<string> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, most / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  // A browser that cannot write the asked kind gives a PNG, which is fine too.
  return canvas.toDataURL(type, 0.9);
}

/**
 * The main colour of a picture, as "#rrggbb": the strongest group of similar, clearly coloured pixels.
 * Null for a picture that is all grey, black or white.
 */
function colourOf(picture: HTMLImageElement): string | null {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(picture, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  // Twelve groups around the colour wheel; each pixel counts by how strong its colour is.
  const groups = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const light = (max + min) / 510;
    const strength = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    if (strength < 0.3 || light < 0.15 || light > 0.85) continue;
    const span = max - min;
    const hue = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
    const group = groups[Math.floor(hue * 2) % 12];
    group.weight += strength;
    group.r += r * strength;
    group.g += g * strength;
    group.b += b * strength;
  }
  const best = groups.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight < 4) return null;
  const hex = (value: number) => Math.round(value / best.weight).toString(16).padStart(2, '0');
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}

/** A stored picture, ready to draw. Null until it has loaded, and when there is none. */
function usePicture(address: string | null): HTMLImageElement | null {
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!address) {
      setPicture(null);
      return;
    }
    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (alive) setPicture(image);
    };
    image.src = address;
    return () => {
      alive = false;
    };
  }, [address]);
  return picture;
}

export function App() {
  const [project, setProject] = useState<Project | null>(null);
  const [past, setPast] = useState<Project[]>([]);
  const [kit] = useState(readKit);
  const pro = usePro();
  const [proOpen, setProOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => ({
    ...DEFAULT_SETTINGS,
    brand: kit.brand ?? DEFAULT_SETTINGS.brand,
    template: kit.template ?? DEFAULT_SETTINGS.template,
    format: kit.format ?? DEFAULT_SETTINGS.format,
    pauses: kit.pauses ?? DEFAULT_SETTINGS.pauses,
    callerFace: kit.callerFace ?? DEFAULT_SETTINGS.callerFace,
    cover: kit.cover ?? DEFAULT_SETTINGS.cover,
  }));
  // A picture of the person's own for the agent and for the other side. Kept in this browser, like the logo.
  const [faces, setFaces] = useState<{ agent: string | null; caller: string | null }>({ agent: kit.agentPicture ?? null, caller: kit.callerPicture ?? null });
  // The first page can be looked at again while a clip is open: the clip is kept.
  const [home, setHome] = useState(false);
  // A look or a colour the pointer rests on: shown in the preview, not chosen yet.
  const [peek, setPeek] = useState<Peek | null>(null);
  // Counts the visits to the Look tab: each one may move the preview to a moment worth judging a look by.
  const [cue, setCue] = useState(0);
  const [logo, setLogo] = useState<string | null>(kit.logo ?? null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [problem, setProblem] = useState('');
  const [model, setModel] = useState(kit.model ?? 0);
  const [mascots, setAssets] = useState<Assets>({ agent: null, mark: null, logo: null });
  const [made, setMade] = useState<Made | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);
  const [tab, setTab] = useState('words');
  const [listening, setListening] = useState(false);
  const listener = useRef<Listener | null>(null);
  const stopper = useRef<AbortController | null>(null);

  // The font and the small mascot of the mark, once.
  useEffect(() => {
    let alive = true;
    void Promise.all([loadFonts(), loadMascot({ shape: 'square', accessory: 'antenna', face: 'button' }, 128)]).then(([, mark]) => {
      if (alive) setAssets((a) => ({ ...a, mark }));
    });
    return () => {
      alive = false;
    };
  }, []);
  // The kit is kept for the next visit.
  useEffect(() => {
    try {
      localStorage.setItem(KIT_KEY, packKit(settings, model, logo, faces));
    } catch {
      // Storage is full or switched off: the page works the same, it just forgets.
    }
  }, [settings, model, logo, faces]);
  const logoPicture = usePicture(logo);
  const agentPicture = usePicture(faces.agent);
  const callerPicture = usePicture(faces.caller);
  const logoColour = useMemo(() => (logoPicture ? colourOf(logoPicture) : null), [logoPicture]);
  const assets = useMemo<Assets>(() => ({ ...mascots, logo: logoPicture, agentPicture, callerPicture }), [mascots, logoPicture, agentPicture, callerPicture]);
  // The agent's face follows its name.
  const agentName = settings.brand.agentName;
  useEffect(() => {
    let alive = true;
    void loadMascot(lookFor(agentName)).then((agent) => {
      if (alive) setAssets((a) => ({ ...a, agent }));
    });
    return () => {
      alive = false;
    };
  }, [agentName]);
  // The other side gets a mascot only when asked for. It follows that side's name, and never matches the agent's by accident.
  const callerName = settings.brand.callerName;
  const callerFace = settings.callerFace;
  useEffect(() => {
    if (callerFace !== 'mascot') {
      setAssets((a) => ({ ...a, caller: null }));
      return;
    }
    let alive = true;
    void loadMascot(lookFor(`${callerName} on the phone`)).then((caller) => {
      if (alive) setAssets((a) => ({ ...a, caller }));
    });
    return () => {
      alive = false;
    };
  }, [callerName, callerFace]);

  // Cutting and mixing the sound goes through the whole recording, which takes a moment for a long call. It only
  // depends on the recording, the chosen part and the pauses, so a click on a word does not redo it.
  const { range, pauses, format, cover } = settings;
  // The paid plan takes the mark off. Without a paid plan set up, every clip carries it, as before.
  const watermark = settings.watermark && !pro.on;
  const pcm = project?.pcm;
  const kind = project?.kind;
  const agentChannel = project?.agentChannel;
  const speech = project?.speech;
  const mix = useMemo(() => (pcm && kind && speech ? mixFor({ pcm, kind, agentChannel: agentChannel ?? 0, speech }, { range, pauses }) : null), [pcm, kind, agentChannel, speech, range, pauses]);
  const cut = useMemo(() => (mix && project && project.words.length ? clipFrom(mix, project, cover) : null), [mix, project, cover]);
  const clip = useMemo(() => (cut ? { clip: cut, scene: sceneFor(cut, { format, brand: settings.brand, watermark }) } : null), [cut, format, settings.brand, watermark]);
  const template = templateById(settings.template);
  const tried = useMemo(
    () => (peek && cut ? { template: peek.template ? templateById(peek.template) : undefined, scene: peek.accent ? sceneFor(cut, { format, brand: { ...settings.brand, accent: peek.accent }, watermark }) : undefined } : null),
    [peek, cut, format, settings.brand, watermark],
  );
  // The moment a look is best judged by: a line with a hidden word in it, near its end, so both sides,
  // a few bubbles and the bar over a private word are on screen.
  const poster = useMemo(() => {
    const scene = clip?.scene;
    if (!scene) return 0;
    const line = scene.lines.find((l) => l.words.some((word) => word.bleep)) ?? scene.lines.find((l) => l.start > 1) ?? scene.lines[0];
    return line ? Math.max(0, Math.min(line.end - 0.05, scene.talk - 0.1)) : 0;
  }, [clip]);

  const forget = () => {
    if (made) URL.revokeObjectURL(made.url);
    setMade(null);
  };
  /** A change to the words. The state before it is kept, so it can be taken back. */
  const change = (next: Project) => {
    if (next === project) return;
    forget();
    if (project) setPast((p) => [...p.slice(-(UNDO_STEPS - 1)), project]);
    setProject(next);
  };
  const undo = () => {
    const before = past[past.length - 1];
    if (!before) return;
    forget();
    setPast((p) => p.slice(0, -1));
    setProject(before);
  };
  /** A recording that was just opened: nothing to take back yet, and the words come first. */
  const begin = (opened: Project) => {
    setPast([]);
    setTab('words');
    setProject(opened);
    goEditor();
  };
  // The editor is a step of its own in the browser's history, so the browser's Back button leads to the first page too.
  const goEditor = () => {
    setHome(false);
    if (history.state?.view !== 'editor') history.pushState({ view: 'editor' }, '');
    window.scrollTo(0, 0);
  };
  const goHome = () => {
    if (history.state?.view === 'editor') history.back();
    else setHome(true);
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const onMove = () => setHome(history.state?.view !== 'editor');
    window.addEventListener('popstate', onMove);
    return () => window.removeEventListener('popstate', onMove);
  }, []);
  const set = (patch: Partial<Settings>) => {
    forget();
    setSettings((s) => ({ ...s, ...patch }));
  };
  const brand = (patch: Partial<Brand>) => set({ brand: { ...settings.brand, ...patch } });

  // Ctrl+Z takes back the last change to the words, unless a text box is being typed in (it has its own undo).
  const undoNow = useRef(undo);
  undoNow.current = undo;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return;
      event.preventDefault();
      undoNow.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Assistants that work inside the browser can open the sample too (WebMCP). Browsers without it skip this.
  const openNow = useRef(open);
  openNow.current = open;
  useEffect(() => {
    const gone = new AbortController();
    registerAgentTools(() => openNow.current('sample'), gone.signal);
    return () => gone.abort();
  }, []);

  async function open(file: File | 'sample') {
    setProblem('');
    forget();
    try {
      if (file === 'sample') {
        // The sample comes with its words, so there is nothing to download.
        setBusy({ title: 'Opening the recording', note: 'It stays on this computer.', progress: null, steps: ONE_STEP, step: 0 });
        const sample = await loadSample();
        // The sample brings its own names, unless a brand has been set up already.
        setSettings((s) => ({ ...s, range: null, brand: s.brand.name === DEFAULT_BRAND.name ? { ...s.brand, name: sample.business, agentName: sample.agentName } : s.brand }));
        begin(sample.project);
        return;
      }

      setBusy({ title: 'Opening the recording', note: 'It stays on this computer.', progress: null, steps: ALL_STEPS, step: 0 });
      const data = await file.arrayBuffer();
      let pcm: Pcm;
      try {
        pcm = await decode(data);
      } catch {
        throw new Error('This file could not be read as sound. Try an MP3, WAV, M4A or OGG file.');
      }
      const opened = openRecording(pcm, file.name);
      if (opened.duration > LONGEST * 60) throw new Error(`This recording is ${Math.round(opened.duration / 60)} minutes long. For now the limit is ${LONGEST} minutes.`);
      if (opened.duration < 1) throw new Error('This recording is shorter than a second.');

      const chosen = MODELS[model];
      // The listening code is fetched only now: someone who only tries the sample never needs it.
      const { Listener, transcribe } = await import('../src/asr');
      const heard = new Listener();
      listener.current = heard;
      setListening(true);
      try {
        setBusy({ title: 'Getting the speech model', note: `${chosen.megabytes} MB, only the first time. Your browser keeps it.`, progress: 0, steps: ALL_STEPS, step: 1 });
        await heard.load(chosen, { onProgress: (done) => setBusy((b) => (b ? { ...b, progress: done } : b)) });
        setBusy({
          title: 'Listening to the call',
          note: opened.kind === 'split' ? 'Two speakers on two channels: each one is heard on its own.' : 'Everyone is on one channel: the speakers are told apart by their voices.',
          progress: 0,
          steps: ALL_STEPS,
          step: 2,
        });
        const words = await transcribe(heard, { pcm, split: opened.kind === 'split', agentChannel: opened.agentChannel, speech: opened.speech }, (done) => setBusy((b) => (b ? { ...b, progress: done } : b)));
        if (!words.length) throw new Error('No speech was found in this recording.');
        setSettings((s) => ({ ...s, range: null }));
        begin(withWords(opened, words));
      } finally {
        heard.close();
        listener.current = null;
        setListening(false);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== 'Stopped.') setProblem(message);
    } finally {
      setBusy(null);
    }
  }

  async function makeVideo() {
    if (!clip) return;
    forget();
    setProblem('');
    const control = new AbortController();
    stopper.current = control;
    setExporting(0);
    // The code that writes the video file is fetched on the first click, not with the page.
    let isAbort = (_error: unknown): boolean => false;
    try {
      const video = await import('../src/export/video');
      isAbort = video.isAbort;
      const result = await video.exportVideo({ scene: clip.scene, audio: clip.clip.audio, template, assets, signal: control.signal, onProgress: setExporting });
      const name = fileName(settings.brand.name, settings.format, result.extension);
      const url = URL.createObjectURL(result.blob);
      setMade({ url, name, megabytes: result.blob.size / 1e6, result });
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      if (!isAbort(error)) setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setExporting(null);
      stopper.current = null;
    }
  }

  const editing = project && clip && !busy && !home;
  const covered = clip ? clip.clip.bleeps.length : 0;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex min-h-screen flex-col">
        <TopBar
          recording={
            editing ? (
              <>
                <span className="font-medium text-foreground">{project.name}</span> · {clock(project.duration)}
              </>
            ) : null
          }
          onHome={editing ? goHome : () => window.scrollTo({ top: 0, behavior: 'smooth' })}
          action={
            editing ? (
              <Button
                variant="soft"
                size="pill"
                data-testid="another"
                onClick={() => {
                  forget();
                  setProject(null);
                  if (history.state?.view === 'editor') history.back();
                }}
              >
                <span className="max-[380px]:hidden">Another recording</span>
                <span className="min-[381px]:hidden">New clip</span>
              </Button>
            ) : busy ? null : project && clip ? (
              <Button variant="ink" size="pill" data-testid="back-to-clip" onClick={goEditor}>
                <span className="max-[380px]:hidden">Back to your clip</span>
                <span className="min-[381px]:hidden">Your clip</span>
                <ArrowRight aria-hidden="true" />
              </Button>
            ) : (
              <Button variant="ink" size="pill" data-testid="sample-top" onClick={() => void open('sample')}>
                <span className="max-[380px]:hidden">Try the sample call</span>
                <span className="min-[381px]:hidden">Sample call</span>
              </Button>
            )
          }
        />

        {problem && (
          <div className="mx-auto mt-5 w-full max-w-[1320px] px-5">
            <div className="flex items-start gap-3 rounded-lg border border-warn-foreground/20 bg-warn px-4 py-3 text-warn-foreground" role="alert">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="flex-1 text-sm" data-testid="problem">
                {problem}
              </p>
              <button type="button" className="rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-current" aria-label="Close this message" onClick={() => setProblem('')}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {busy ? (
          <Working busy={busy} onStop={listening ? () => listener.current?.close() : null} />
        ) : !project || !clip || home ? (
          <>
            <Start model={model} onModel={setModel} onOpen={open} longest={LONGEST} />
            <About onOpen={open} />
          </>
        ) : (
          <main className="mx-auto grid w-full max-w-[1320px] items-start gap-x-8 gap-y-6 px-5 py-6 lg:grid-cols-[minmax(0,1fr)_440px]">
            <Tabs
              value={tab}
              onValueChange={(next) => {
                setTab(next);
                setPeek(null);
                if (next === 'look') setCue((c) => c + 1);
              }}
              className="min-w-0 gap-3 max-lg:order-2">
              <TabsList className="h-10 bg-primary/8 p-1">
                <TabsTrigger value="words" className="px-4" data-testid="tab-words">
                  Words
                </TabsTrigger>
                <TabsTrigger value="look" className="px-4" data-testid="tab-look">
                  Look
                </TabsTrigger>
              </TabsList>
              {/* Both stay on the page, so a half-typed line or a chosen part is still there after a look at the other tab. */}
              <TabsContent value="words" forceMount tabIndex={-1} className="data-[state=inactive]:hidden">
                <Words project={project} settings={settings} onProject={change} onRange={(range) => set({ range })} onUndo={past.length ? undo : null} />
              </TabsContent>
              <TabsContent value="look" forceMount tabIndex={-1} className="data-[state=inactive]:hidden">
                <Look
                  settings={settings}
                  scene={clip.scene}
                  assets={assets}
                  onSet={set}
                  onBrand={brand}
                  onPeek={setPeek}
                  logo={logo}
                  logoColour={logoColour}
                  onLogo={(file) => {
                    forget();
                    if (!file) setLogo(null);
                    else shrinkPicture(file).then(setLogo, () => setProblem('This picture could not be read. Try a PNG or JPG file.'));
                  }}
                  faces={faces}
                  onFace={(who, file) => {
                    forget();
                    if (!file) setFaces((f) => ({ ...f, [who]: null }));
                    else shrinkPicture(file, 512, 'image/webp').then((picture) => setFaces((f) => ({ ...f, [who]: picture })), () => setProblem('This picture could not be read. Try a PNG or JPG file.'));
                  }}
                  onReset={() => {
                    forget();
                    setLogo(null);
                    setFaces({ agent: null, caller: null });
                    setSettings((s) => ({ ...DEFAULT_SETTINGS, brand: { ...DEFAULT_BRAND }, range: s.range }));
                  }}
                />
              </TabsContent>
            </Tabs>

            {/* The full view of the clip lies over everything, the bar at the top included. */}
            <div className="relative grid gap-4 has-[[data-big]]:z-50 lg:sticky lg:top-20">
              <Player scene={clip.scene} audio={clip.clip.audio} template={template} assets={assets} tried={tried} cue={cue} poster={poster} />
              <div className="rounded-[22px] border bg-card p-3 shadow-soft">
                {exporting === null ? (
                  <Button variant="brand" size="xl" className="w-full" data-testid="export" onClick={makeVideo}>
                    <Download aria-hidden="true" />
                    Make the video
                  </Button>
                ) : (
                  <div className="flex h-11 items-center gap-3 px-1">
                    <Progress value={Math.round(exporting * 100)} className="flex-1 bg-primary/15 [&>[data-slot=progress-indicator]]:bg-brand" data-testid="export-progress" aria-label="Making the video" />
                    <span className="w-9 text-right text-sm text-muted-foreground tabular-nums">{Math.round(exporting * 100)}%</span>
                    <Button variant="outline" size="sm" data-testid="export-stop" onClick={() => stopper.current?.abort()}>
                      Stop
                    </Button>
                  </div>
                )}
                {made && exporting === null && (
                  <p className="mt-3 flex items-start gap-2 px-1 text-sm" data-testid="made">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                    <span>
                      Saved as{' '}
                      <a className="font-medium underline underline-offset-2" href={made.url} download={made.name}>
                        {made.name}
                      </a>{' '}
                      <span className="text-muted-foreground">
                        ({made.megabytes.toFixed(1)} MB, {made.result.width}×{made.result.height}, {clock(made.result.duration)})
                      </span>
                    </span>
                  </p>
                )}
                {pro.offered && (
                  <p className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2 text-sm" data-testid="pro-line" data-mark={clip.scene.watermark ? 'on' : 'off'}>
                    {pro.on ? (
                      <span className="flex items-center gap-2">
                        <BadgeCheck className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />
                        Pro: no mark on your clips
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Free clips carry a small &ldquo;Made with {PRODUCT}&rdquo; mark.</span>
                    )}
                    <button type="button" className="shrink-0 rounded-md font-medium underline decoration-foreground/25 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" data-testid="pro-open" onClick={() => setProOpen(true)}>
                      {pro.on ? 'Manage' : 'Remove it'}
                    </button>
                  </p>
                )}
                <p className="mt-2.5 px-1 text-xs text-muted-foreground tabular-nums" data-testid="summary">
                  {clock(clip.scene.duration)} long · {FORMATS[settings.format].width}×{FORMATS[settings.format].height}
                  <span className="mt-0.5 block">
                    The sound is your own recording.{' '}
                    {covered === 0 ? 'Nothing in it is hidden.' : `${covered} private ${covered === 1 ? 'detail is' : 'details are'} ${settings.cover === 'silence' ? 'made silent' : 'covered by a soft tone'}.`}
                  </span>
                </p>
              </div>
            </div>
          </main>
        )}
        {pro.offered && <ProDialog pro={pro} open={proOpen} onOpenChange={setProOpen} />}
      </div>
    </TooltipProvider>
  );
}
