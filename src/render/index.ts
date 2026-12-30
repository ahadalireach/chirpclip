import { drawCall, type Assets, type Theme } from './call';
import type { Ctx } from './kit';
import type { Scene } from './scene';
import { drawStage } from './stage';

export type { Assets } from './call';
export type { Ctx } from './kit';
export * from './scene';
export { loadMascot, lookFor, mascotFrames, type MascotLook, type MascotPictures } from './mascot';

/** A look for the video. `draw` paints one moment; the same scene and time always give the same picture. */
export interface Template {
  id: string;
  name: string;
  note: string;
  draw(ctx: Ctx, scene: Scene, time: number, assets: Assets): void;
}

const NIGHT: Theme = {
  bg: '#151411',
  card: '#22201c',
  line: '#37342e',
  ink: '#f1efe8',
  muted: '#aeaba0',
  callerBubble: '#2b2924',
  callerInk: '#f1efe8',
  glow: 0.2,
};

const PAPER: Theme = {
  bg: '#f2f1ed',
  card: '#ffffff',
  line: '#d6d3ca',
  ink: '#22211c',
  muted: '#64625a',
  callerBubble: '#ffffff',
  callerInk: '#22211c',
  glow: 0.13,
};

const DUSK: Theme = {
  bg: '#101425',
  card: '#1a2038',
  line: '#2c3558',
  ink: '#eef0fb',
  muted: '#a2a8c6',
  callerBubble: '#222a48',
  callerInk: '#eef0fb',
  // Less of the brand colour in the light than Night has, so the blue stays blue under a warm colour.
  glow: 0.11,
};

const SAND: Theme = {
  bg: '#f4e9d8',
  card: '#fffaf1',
  line: '#e0cfb4',
  ink: '#2a2018',
  muted: '#76644f',
  callerBubble: '#fffaf1',
  callerInk: '#2a2018',
  glow: 0.14,
};

export const TEMPLATES: Template[] = [
  { id: 'night', name: 'Night', note: 'Dark, calm, reads well in any feed', draw: (ctx, scene, time, assets) => drawCall(ctx, scene, time, assets, NIGHT) },
  { id: 'paper', name: 'Paper', note: 'Light and clean, like a page', draw: (ctx, scene, time, assets) => drawCall(ctx, scene, time, assets, PAPER) },
  { id: 'stage', name: 'Stage', note: 'Your colour fills the frame, one big line at a time', draw: drawStage },
  { id: 'dusk', name: 'Dusk', note: 'Deep blue, a little softer than Night', draw: (ctx, scene, time, assets) => drawCall(ctx, scene, time, assets, DUSK) },
  { id: 'sand', name: 'Sand', note: 'Warm cream, easy on the eyes', draw: (ctx, scene, time, assets) => drawCall(ctx, scene, time, assets, SAND) },
];

export function templateById(id: string): Template {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}

/**
 * Paints one moment onto a canvas of any size. The scene is always drawn at its own size and scaled,
 * so a small preview and the full export break their lines in exactly the same places.
 */
export function drawFrame(ctx: Ctx, template: Template, scene: Scene, time: number, assets: Assets, pixelWidth: number): void {
  const scale = pixelWidth / scene.width;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  template.draw(ctx, scene, time, assets);
  ctx.restore();
}
