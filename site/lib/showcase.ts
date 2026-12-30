import { useEffect, useState } from 'react';
import { cutClip, DEFAULT_SETTINGS, linesOf, sceneFor } from '../../src/app/project';
import { DEFAULT_BRAND, loadMascot, lookFor, type Assets, type Format, type Scene } from '../../src/render';
import { loadFonts } from '../../src/render/fonts';
import type { Line } from '../../src/types';
import { loadSample } from './sample';

/** The sample call, ready to show on the first page: laid out in each size, with its face and its found words. */
export interface Showcase {
  agentName: string;
  /** The lines around the hidden words, as the page found them. */
  lines: Line[];
  scenes: Record<Format, Scene>;
  assets: Assets;
}

let pending: Promise<Showcase> | null = null;

/** Cut once for the whole page, however many parts of it show the sample. */
export function loadShowcase(): Promise<Showcase> {
  pending ??= make().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

async function make(): Promise<Showcase> {
  const [sample] = await Promise.all([loadSample(), loadFonts()]);
  const brand = { ...DEFAULT_BRAND, name: sample.business, agentName: sample.agentName };
  const clip = cutClip(sample.project, DEFAULT_SETTINGS);
  const scene = (format: Format) => sceneFor(clip, { format, brand, watermark: false });
  const agent = await loadMascot(lookFor(sample.agentName));
  const all = linesOf(sample.project).map((entry) => entry.line);
  // Each line with something hidden, and the line before it (the question that was answered).
  const keep = new Set<number>();
  all.forEach((line, i) => {
    if (line.words.some((word) => word.bleep)) {
      keep.add(i);
      if (i > 0) keep.add(i - 1);
    }
  });
  return {
    agentName: sample.agentName,
    lines: all.filter((_, i) => keep.has(i)).slice(0, 8),
    scenes: { vertical: scene('vertical'), square: scene('square'), wide: scene('wide') },
    assets: { agent, mark: null, logo: null },
  };
}

/** Null until the sample is ready; stays null if it cannot be loaded (the page still reads without it). */
export function useShowcase(): Showcase | null {
  const [shown, setShown] = useState<Showcase | null>(null);
  useEffect(() => {
    let alive = true;
    void loadShowcase()
      .then((made) => alive && setShown(made))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return shown;
}
