import { Maximize2, Minimize2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clock, drawFrame, type Assets, type Scene, type Template } from '../src/render';
import type { Pcm } from '../src/types';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

/**
 * The clip as it will look and sound: one canvas, play and pause, sound on and off, and a bar to move through it.
 * "Full view" shows the same clip over the whole window, drawn at its real size.
 */
export function Player({
  scene,
  audio,
  template,
  assets,
  tried,
  cue,
  poster,
}: {
  scene: Scene;
  audio: Pcm;
  template: Template;
  assets: Assets;
  /** A look or a colour that is only being tried: drawn in place of the chosen one, nothing else changes. */
  tried?: { template?: Template; scene?: Scene } | null;
  /** When this number changes and the clip still stands at its start, the preview moves to `poster`. */
  cue?: number;
  /** A moment with enough on screen to judge a look by, in seconds. */
  poster?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [big, setBig] = useState(false);
  const sound = useRef<AudioContext | null>(null);
  const volume = useRef<GainNode | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const frame = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);
  const whole = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    try {
      source.current?.stop();
    } catch {
      // Already ended.
    }
    source.current = null;
    cancelAnimationFrame(frame.current);
    setPlaying(false);
  }, []);

  // A changed clip: stop, and stay inside its length.
  useEffect(() => {
    stop();
    setTime((t) => Math.min(t, scene.duration));
  }, [scene, audio, stop]);
  useEffect(() => stop, [stop]);

  // Half size is plenty for the small preview and keeps it quick; the full view and the export draw at full size.
  const width = big ? scene.width : Math.round(scene.width / 2);
  const height = big ? scene.height : Math.round(scene.height / 2);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawFrame(ctx, tried?.template ?? template, tried?.scene ?? scene, Math.min(time, scene.duration), assets, width);
  }, [scene, template, assets, time, width, tried]);

  // The very start of a clip shows little. Someone who opens the looks without having played anything gets a fuller moment.
  const cued = useRef(cue);
  useEffect(() => {
    if (cue === cued.current) return;
    cued.current = cue;
    if (poster && !source.current) setTime((t) => (t < 0.05 ? Math.min(poster, scene.duration) : t));
    // Only a new visit moves the clip, not a change of the clip itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue]);

  // Sound off only quiets the preview. The video that is made always has its sound.
  useEffect(() => {
    if (volume.current) volume.current.gain.value = muted ? 0 : 1;
  }, [muted]);

  const play = () => {
    const ctx = (sound.current ??= new AudioContext());
    void ctx.resume();
    if (!volume.current) {
      volume.current = ctx.createGain();
      volume.current.connect(ctx.destination);
    }
    volume.current.gain.value = muted ? 0 : 1;
    const from = time >= scene.duration - 0.05 ? 0 : time;
    const samples = audio.channels[0] ?? new Float32Array(0);
    if (samples.length && from < samples.length / audio.sampleRate) {
      const buffer = ctx.createBuffer(1, samples.length, audio.sampleRate);
      buffer.getChannelData(0).set(samples);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(volume.current);
      node.start(0, from);
      source.current = node;
    }
    const began = performance.now();
    setPlaying(true);
    const tick = () => {
      const now = from + (performance.now() - began) / 1000;
      if (now >= scene.duration) {
        setTime(scene.duration);
        stop();
        return;
      }
      setTime(now);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  // The space bar plays and pauses, unless something that uses the space bar itself has the focus.
  const toggle = useRef(() => {});
  toggle.current = playing ? stop : play;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, button, a, [role]:not([role=dialog]), [contenteditable]')) return;
      event.preventDefault();
      toggle.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The full view: the page behind it stays still, Escape closes it, and the focus comes back to where it was.
  useEffect(() => {
    if (!big) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // The play button gets the focus, so the space bar plays right away.
    whole.current?.querySelector<HTMLElement>('[data-testid=play]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBig(false);
    };
    window.addEventListener('keydown', onKey);
    const back = opener.current;
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener('keydown', onKey);
      back?.focus();
    };
  }, [big]);

  return (
    <div
      ref={whole}
      className={cn('grid gap-3', big && 'fixed inset-0 z-50 grid-rows-[minmax(0,1fr)_auto] justify-items-center bg-[#120e0b]/95 p-4 backdrop-blur-md sm:p-6')}
      data-big={big || undefined}
      data-testid="player"
      role={big ? 'dialog' : undefined}
      aria-modal={big || undefined}
      aria-label={big ? 'The clip in full view' : undefined}
      onClick={(event) => {
        // A click on the dark around the clip closes the full view.
        if (big && event.target === event.currentTarget) setBig(false);
      }}
    >
      <div className={cn('relative grid place-items-center', big ? 'min-h-0 w-full' : 'rounded-xl bg-screen p-2')} onClick={(event) => big && event.target === event.currentTarget && setBig(false)}>
        <canvas
          ref={canvas}
          width={width}
          height={height}
          className={cn('block h-auto w-auto', big ? 'max-h-[calc(100dvh-7.5rem)] max-w-[calc(100vw-2rem)] rounded-xl shadow-[0_30px_80px_-20px_rgb(0_0_0/0.7)] sm:max-w-[calc(100vw-3rem)]' : 'max-h-[calc(100vh-18.5rem)] min-h-[200px] max-w-full rounded-md')}
          data-testid="preview"
          aria-label="Preview of the clip"
        />
        {big && (
          <button
            type="button"
            className="absolute top-0 right-0 grid size-10 place-items-center rounded-full bg-white/12 text-white outline-none hover:bg-white/20 focus-visible:ring-[3px] focus-visible:ring-white/50"
            data-testid="view-close"
            aria-label="Close the full view"
            title="Close (Esc)"
            onClick={() => setBig(false)}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className={cn('flex items-center gap-3', big && 'w-full max-w-[720px] rounded-full bg-card py-2 pr-3.5 pl-2 shadow-lift')}>
        <Button variant="outline" size="icon" className="shrink-0 rounded-full bg-card" onClick={playing ? stop : play} data-testid="play" aria-label={playing ? 'Pause' : 'Play'} title="Space bar plays and pauses">
          {playing ? <Pause className="fill-current" aria-hidden="true" /> : <Play className="ml-0.5 fill-current" aria-hidden="true" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="-ml-1.5 shrink-0 rounded-full text-muted-foreground"
          onClick={() => setMuted((m) => !m)}
          data-testid="mute"
          aria-pressed={muted}
          aria-label={muted ? 'Turn the sound on' : 'Turn the sound off'}
          title={muted ? 'Sound is off here. The video you make still has its sound.' : 'Turn the sound off'}
        >
          {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
        </Button>
        <Slider
          className="min-w-0 flex-1 [&_[data-slot=slider-range]]:bg-brand [&_[data-slot=slider-track]]:bg-primary/15"
          min={0}
          max={scene.duration}
          step={0.01}
          value={[Math.min(time, scene.duration)]}
          thumbLabel="Move through the clip"
          // The bar moves in hundredths for the mouse; with the keyboard an arrow is one second, five with Shift.
          onKeyDownCapture={(event) => {
            const way = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
            if (!way) return;
            event.preventDefault();
            event.stopPropagation();
            stop();
            setTime(Math.max(0, Math.min(scene.duration, time + way * (event.shiftKey ? 5 : 1))));
          }}
          onValueChange={([value]) => {
            stop();
            setTime(value);
          }}
        />
        <span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums" data-testid="time">
          {clock(time)} / {clock(scene.duration)}
        </span>
        {/* Next to the time, not on the clip: nothing lies over the picture. */}
        <Button
          ref={opener}
          variant="ghost"
          size="icon"
          className="-mr-1.5 -ml-1 shrink-0 rounded-full text-muted-foreground"
          onClick={() => setBig((b) => !b)}
          data-testid={big ? 'view-small' : 'view-full'}
          aria-label={big ? 'Leave the full view' : 'See the clip in full view'}
          title={big ? 'Leave the full view (Esc)' : 'Full view'}
        >
          {big ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}
