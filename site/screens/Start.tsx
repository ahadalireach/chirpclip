import { AudioLines, LockKeyhole, Play, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { MODELS } from '../../src/asr/models';
import { FORMATS, templateById, type Format } from '../../src/render';
import { LiveClip } from '@/components/LiveClip';
import { AnimatedGroup } from '@/components/motion/animated-group';
import { Button } from '@/components/ui/button';
import { EdgeLight } from '@/components/EdgeLight';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useShowcase, type Showcase } from '@/lib/showcase';
import { cn } from '@/lib/utils';

/** The first screen: what this is, where the recording goes, and the sample call playing in every look as proof. */
export function Start({ model, onModel, onOpen, longest }: { model: number; onModel: (index: number) => void; onOpen: (file: File | 'sample') => void; longest: number }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const sample = useShowcase();

  return (
    <main className="relative">
      {/* A warm light behind the headline: the page is not flat white, and not a gradient you notice. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-24 h-[720px] bg-[radial-gradient(60%_60%_at_50%_0%,#fdeadb_0%,rgb(253_234_219/0.55)_38%,transparent_72%)]" />

      <AnimatedGroup preset="blur-slide" className="relative mx-auto flex w-full max-w-[1240px] flex-col items-center px-5 pt-12 text-center sm:pt-16 lg:pt-20">
        <p className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-white/70 py-1.5 pr-4 pl-3 text-sm font-medium whitespace-nowrap text-foreground/80 shadow-soft backdrop-blur">
          <LockKeyhole className="size-3.5 text-brand-ink" aria-hidden="true" />
          <span className="sm:hidden">Nothing leaves your browser</span>
          <span className="hidden sm:inline">Runs in your browser. The recording never leaves your computer.</span>
        </p>

        <h1 className="display mt-7 max-w-[14ch] text-[clamp(2.7rem,7.2vw,5.5rem)] leading-[1] text-balance">
          Turn a voice agent call into a <span className="text-brand">demo clip.</span>
        </h1>

        <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-balance text-muted-foreground sm:text-xl">
          Captions word by word, both speakers on screen, every name and number bleeped. Ready for LinkedIn, X and Shorts in about a minute.
        </p>

        <div className="relative mt-9 w-full max-w-[840px] rounded-[28px] border border-white/80 bg-white/60 p-2 text-left shadow-lift backdrop-blur-xl">
          <EdgeLight reach={320} />
          <div
            data-testid="drop"
            className={cn('relative flex flex-col gap-5 rounded-[20px] border border-dashed border-input bg-white/70 px-5 py-5 transition-colors sm:flex-row sm:items-center', over && 'border-brand bg-brand-soft')}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              const file = event.dataTransfer.files[0];
              if (file) onOpen(file);
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                <AudioLines className="size-[22px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[17px] font-semibold tracking-[-0.01em]">Drop a call recording here</p>
                <p className="text-sm text-muted-foreground">MP3, WAV, M4A or OGG, up to {longest} minutes</p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button variant="brand" size="xl" onClick={() => input.current?.click()}>
                <Upload aria-hidden="true" />
                Choose a file
              </Button>
              <Button variant="soft" size="xl" data-testid="sample" onClick={() => onOpen('sample')}>
                <Play className="fill-current" aria-hidden="true" />
                Try the sample call
              </Button>
            </div>
            <input
              ref={input}
              type="file"
              accept="audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.ogg,.webm,.mp4"
              hidden
              data-testid="file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onOpen(file);
              }}
            />
          </div>
          <div className="relative flex flex-col gap-x-4 gap-y-2 px-4 pt-3 pb-2 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm text-muted-foreground">The words are found by a speech model that runs in this browser. It downloads once. English for now.</p>
            <Select value={String(model)} onValueChange={(value) => onModel(Number(value))}>
              <SelectTrigger size="sm" className="w-full rounded-full bg-white/80 sm:w-[190px]" data-testid="model" aria-label="Speech model">
                <SelectValue>
                  {MODELS[model].name} · {MODELS[model].megabytes} MB
                </SelectValue>
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                {MODELS.map((m, i) => (
                  <SelectItem key={m.id} value={String(i)} data-testid={`model-${i}`} textValue={m.name}>
                    <span>
                      {m.name} · {m.megabytes} MB
                    </span>
                    <span className="text-muted-foreground">{m.note}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </AnimatedGroup>

      <Stage sample={sample} />
    </main>
  );
}

/**
 * One call in three of the looks and all three sizes, standing side by side on one line like devices on a shelf.
 * The two outer clips are made the same height (a square 1.2 wide is as tall as a 16:9 clip 2.13 wide),
 * nothing covers anything else, and the three names sit on one line under them.
 */
const SHOWN: { look: string; format: Format; pixels: number; frame: string }[] = [
  { look: 'paper', format: 'square', pixels: 640, frame: 'hidden md:block' },
  { look: 'stage', format: 'vertical', pixels: 600, frame: 'mx-auto w-[64%] max-w-[300px] sm:w-[42%] md:w-full md:max-w-none' },
  { look: 'night', format: 'wide', pixels: 1040, frame: 'hidden md:block' },
];

function Stage({ sample }: { sample: Showcase | null }) {
  return (
    <section className="relative mx-auto mt-14 w-full max-w-[1320px] px-3 sm:mt-20 sm:px-5" aria-label="The sample call as finished clips">
      <div className="relative overflow-hidden rounded-[32px] border border-white/80 bg-[radial-gradient(110%_120%_at_50%_0%,#fffbf5_0%,#fdf2e6_48%,#fbe4d0_100%)] px-5 pt-10 pb-8 shadow-[inset_0_1px_0_white,0_30px_60px_-40px_rgb(110_50_15/0.35)] sm:rounded-[44px] sm:px-10 sm:pt-14 sm:pb-10 lg:px-14 lg:pt-16">
        <div className="relative mx-auto grid max-w-[1160px] grid-cols-1 items-end gap-x-6 md:grid-cols-[1.2fr_1fr_2.1333fr] lg:gap-x-10">
          {SHOWN.map(({ look, format, pixels, frame }) => (
            <figure key={look} className={cn('min-w-0', frame)}>
              <div className={cn('shadow-[0_30px_50px_-28px_rgb(110_50_15/0.55)]', format === 'vertical' ? 'rounded-[30px] bg-linear-to-b from-[#3d2e27] to-[#1e1612] p-2 ring-1 ring-black/10 sm:rounded-[34px] sm:p-2.5' : 'rounded-[20px] border border-white bg-white/70 p-1.5 sm:p-2')}>
                <LiveClip look={look} format={format} scene={sample?.scenes[format] ?? null} assets={sample?.assets ?? null} pixels={pixels} className={cn('bg-black/10', format === 'vertical' ? 'rounded-[22px] sm:rounded-[25px]' : 'rounded-[13px]')} />
              </div>
              <figcaption className="mt-5 flex justify-center">
                <span className="rounded-full border border-white/80 bg-white/80 px-3 py-1 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-soft">
                  {templateById(look).name} <span className="font-medium text-muted-foreground">· {FORMATS[format].hint.split(' · ')[0]}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-muted-foreground">
        <span className="md:hidden">A made-up call, as the clip comes out. Sound is off here.</span>
        <span className="hidden md:inline">One made-up call, in three of the five looks and all three sizes. Sound is off here.</span>
      </p>
    </section>
  );
}
