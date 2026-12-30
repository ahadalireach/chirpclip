import { drawMascot, lookFromSeed, normalizeLook, type MascotLook } from 'chirpling';

/*
 * The agent's face: a Chirpling mascot that opens its mouth with the loudness of the voice and blinks.
 * `mascotFrames` only builds SVG text (testable anywhere); `loadMascot` turns it into pictures a canvas
 * can draw, which needs a browser.
 */

export type { MascotLook };

/** How many mouth positions there are, from closed to wide open. */
export const MOUTHS = 4;

const MOUTH = /<g class="m-mouth">[\s\S]*?<\/g>/;
const EYES = '<g class="m-eyes">';

/** A look for an agent that has none yet: always the same for the same name. */
export function lookFor(name: string): MascotLook {
  return { ...lookFromSeed(name.trim().toLowerCase() || 'agent'), arms: true, feet: true };
}

/** The mouth drawn at each step. Step 0 keeps the mascot's own smile. */
function mouth(step: number, ink: string): string | null {
  if (step <= 0) return null;
  const shapes = ['M52.5 74Q60 80.5 67.5 74Z', 'M51 73.2Q60 86 69 73.2Z', 'M49.5 72.4Q60 91 70.5 72.4Z'];
  const path = `<path d="${shapes[Math.min(step, shapes.length) - 1]}" fill="${ink}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>`;
  const tongue = step >= 3 ? '<path d="M55 81.5Q60 85.5 65 81.5Q60 78.6 55 81.5Z" fill="#ff6b8a"/>' : '';
  return `<g class="m-mouth">${path}${tongue}</g>`;
}

/**
 * SVG text for every state of the face: `frames[eyes][mouth]`, eyes 0 = open, 1 = shut.
 * When the mascot's drawing has no mouth or eyes to change (a future version might differ), the plain
 * drawing is used for every state, so the worst case is a face that does not move.
 */
export function mascotFrames(look: MascotLook, size = 512): string[][] {
  const full = normalizeLook({ ...look, mood: 'idle', label: '' });
  const base = drawMascot(full, { size });
  const frames: string[][] = [];
  for (let eyes = 0; eyes < 2; eyes++) {
    const row: string[] = [];
    for (let step = 0; step < MOUTHS; step++) {
      let svg = base;
      const shape = mouth(step, full.ink);
      if (shape && MOUTH.test(svg)) svg = svg.replace(MOUTH, shape);
      if (eyes === 1 && svg.includes(EYES)) svg = svg.replace(EYES, '<g class="m-eyes" transform="translate(0 58) scale(1 .12) translate(0 -58)">');
      row.push(svg);
    }
    frames.push(row);
  }
  return frames;
}

/** Which mouth position goes with a loudness from 0 to 1. */
export function mouthFor(level: number): number {
  if (level < 0.16) return 0;
  if (level < 0.42) return 1;
  if (level < 0.7) return 2;
  return 3;
}

/** Eyes shut for a moment every few seconds, at times that depend only on the clock. */
export function blinking(time: number): boolean {
  const phase = (time + 1.7) % 4.3;
  return phase < 0.13;
}

/** Pictures of every state, ready to draw. */
export interface MascotPictures {
  frames: CanvasImageSource[][];
  /** Width divided by height. */
  aspect: number;
}

/** Draws every state once to its own small canvas. Browser only. */
export async function loadMascot(look: MascotLook, size = 512): Promise<MascotPictures> {
  const svgs = mascotFrames(look, size);
  let aspect = 136 / 140;
  const frames: CanvasImageSource[][] = [];
  for (const row of svgs) {
    const pictures: CanvasImageSource[] = [];
    for (const svg of row) {
      const image = new Image();
      image.decoding = 'async';
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      aspect = image.naturalWidth / image.naturalHeight || aspect;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = Math.round(size / aspect);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      pictures.push(canvas);
    }
    frames.push(pictures);
  }
  return { frames, aspect };
}
