import { useEffect, useRef } from 'react';
import { drawFrame, FORMATS, templateById, type Assets, type Format, type Scene } from '../../src/render';
import { cn } from '@/lib/utils';

/** Every clip on the page counts from the same moment, so they all show the same word. */
const BEGAN = performance.now();

/**
 * The sample call as the video comes out, playing without sound. It is the real picture, drawn live;
 * it rests while it is off screen, and it is a still frame for people who asked for less motion.
 */
export function LiveClip({ look, format, scene, assets, pixels, className }: { look: string; format: Format; scene: Scene | null; assets: Assets | null; pixels: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = FORMATS[format];

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !scene || !assets) return;
    const template = templateById(look);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // A moment with a hidden word on screen, so the bar in the caption shows.
      const line = scene.lines.find((l) => l.words.some((word) => word.bleep)) ?? scene.lines[0];
      drawFrame(ctx, template, scene, line ? Math.max(0, Math.min(line.end - 0.05, scene.talk - 0.1)) : 1, assets, pixels);
      return;
    }
    let seen = true;
    const watcher = new IntersectionObserver(([entry]) => (seen = entry?.isIntersecting ?? true));
    watcher.observe(el);
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Thirty pictures a second, like the video itself.
      if (!seen || now - last < 31) return;
      last = now;
      drawFrame(ctx, template, scene, ((now - BEGAN) / 1000) % scene.duration, assets, pixels);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, [look, scene, assets, pixels]);

  return (
    <canvas
      ref={canvas}
      width={pixels}
      height={Math.round((pixels * height) / width)}
      style={{ aspectRatio: `${width} / ${height}` }}
      className={cn('block h-auto w-full transition-opacity duration-700', scene ? 'opacity-100' : 'opacity-0', className)}
      role="img"
      aria-label={`The sample call as a finished clip in the ${templateById(look).name} look, ${FORMATS[format].label.toLowerCase()} size, playing without sound`}
    />
  );
}
