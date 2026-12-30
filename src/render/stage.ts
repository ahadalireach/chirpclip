import type { Line, Word } from '../types';
import { footer, header, lastScreen, type Assets, type Geometry, type Palette } from './call';
import { drawCover, fitRows, fitText, font, mix, readColor, rgba, roundRect, textOn, type Ctx, type Rgb } from './kit';
import { spoken, wordAt } from './layout';
import { blinking, mouthFor } from './mascot';
import { clamp01, easeOut, loudness, presence, type Scene } from './scene';

/*
 * The "Stage" look: the brand colour fills the frame, the agent stands big in a spotlight, and what is said
 * appears one line at a time in large type with the spoken word marked. Made for a phone screen with the
 * sound off: one thing to look at, one thing to read.
 */

interface StageGeometry extends Pick<Geometry, 'side' | 'header' | 'timer' | 'progress' | 'footer'> {
  headline: { x: number; y: number; size: number; leading: number; rows: string[] } | null;
  /** The spotlight the agent stands in. */
  spot: { cx: number; cy: number; r: number };
  /** The small disc of the other side. */
  guest: { cx: number; cy: number; r: number };
  name: number;
  /** Where the words go: middle, top and bottom. */
  words: { cx: number; top: number; bottom: number; width: number; size: number; smallest: number; rows: number; label: number };
}

interface Row {
  words: { word: Word; x: number; width: number }[];
  width: number;
}
interface Laid {
  size: number;
  rows: Row[];
}
interface Prepared {
  geo: StageGeometry;
  lines: Laid[];
}

const prepared = new WeakMap<Scene, Prepared>();

function geometry(ctx: Ctx, scene: Scene): StageGeometry {
  const W = scene.width;
  const text = scene.brand.headline;
  const headlineFor = (x: number, y: number, width: number, rows: number, size: number, smallest: number) => {
    if (!text) return null;
    const fit = fitRows(ctx, text, width, rows, size, smallest, (s) => (ctx.font = font(700, s)));
    return { x, y, size: fit.size, leading: Math.round(fit.size * 1.14), rows: fit.rows };
  };
  const under = (h: StageGeometry['headline']) => (h ? h.y + h.rows.length * h.leading : 0);

  if (scene.format === 'wide') {
    const side = 88;
    const headline = headlineFor(side, 214, 640, 3, 58, 42);
    const r = headline ? 196 : 258;
    const cy = headline ? Math.min(Math.max(under(headline) + 84 + r, 600), 880 - r) : 540;
    const cx = side + 320;
    return {
      side,
      header: { y: 76, logo: 72, name: 33, tag: 24, width: 640 },
      timer: { right: W - side, y: 82, h: 60, size: 30 },
      headline,
      spot: { cx, cy, r },
      guest: { cx: cx + r * 0.8, cy: cy + r * 0.72, r: r * 0.25 },
      name: 30,
      words: { cx: 1346, top: 220, bottom: 900, width: 940, size: 76, smallest: 56, rows: 4, label: 30 },
      progress: { x: side, y: 972, w: W - side * 2, h: 8 },
      footer: { y: 1034, size: 24 },
    };
  }

  if (scene.format === 'square') {
    const side = 56;
    const headline = headlineFor(side, 132, W - side * 2, 2, 46, 36);
    const r = headline ? 140 : 176;
    const cy = (headline ? under(headline) + 62 : 190) + r;
    return {
      side,
      header: { y: 44, logo: 62, name: 30, tag: 22, width: W - side * 2 - 190 },
      timer: { right: W - side, y: 48, h: 54, size: 27 },
      headline,
      spot: { cx: W / 2, cy, r },
      guest: { cx: W / 2 + r * 0.82, cy: cy + r * 0.7, r: r * 0.27 },
      name: 26,
      words: { cx: W / 2, top: cy + r + 70, bottom: 950, width: W - side * 2 - 40, size: 56, smallest: 44, rows: 3, label: 25 },
      progress: { x: side, y: 984, w: W - side * 2, h: 7 },
      footer: { y: 1040, size: 22 },
    };
  }

  const side = 72;
  const headline = headlineFor(side, 250, W - side * 2, 2, 64, 48);
  const r = headline ? 244 : 300;
  // Room above for the rings, so they never run into the headline or the name.
  const cy = (headline ? under(headline) + 112 : 340) + r;
  return {
    side,
    header: { y: 110, logo: 76, name: 34, tag: 25, width: W - side * 2 - 200 },
    timer: { right: W - side, y: 118, h: 60, size: 30 },
    headline,
    spot: { cx: W / 2, cy, r },
    guest: { cx: W / 2 + r * 0.8, cy: cy + r * 0.72, r: r * 0.25 },
    name: 34,
    words: { cx: W / 2, top: cy + r + 96, bottom: 1670, width: W - side * 2 - 30, size: 76, smallest: 58, rows: 4, label: 32 },
    progress: { x: side, y: 1738, w: W - side * 2, h: 8 },
    footer: { y: 1806, size: 24 },
  };
}

/** Breaks a line into rows at a type size that keeps it within the rows allowed, as far as the smallest size goes. */
function layLine(ctx: Ctx, line: Line, geo: StageGeometry): Laid {
  const { width, smallest, rows: allowed } = geo.words;
  let size = geo.words.size;
  for (;;) {
    ctx.font = font(600, size);
    const space = ctx.measureText(' ').width;
    const rows: Row[] = [{ words: [], width: 0 }];
    for (const word of line.words) {
      const w = ctx.measureText(word.text).width;
      let row = rows[rows.length - 1];
      if (row.words.length && row.width + space + w > width) {
        row = { words: [], width: 0 };
        rows.push(row);
      }
      const x = row.words.length ? row.width + space : 0;
      row.words.push({ word, x, width: w });
      row.width = x + w;
    }
    if (rows.length <= allowed || size <= smallest) return { size, rows };
    size = Math.max(smallest, size - 4);
  }
}

function prepare(ctx: Ctx, scene: Scene): Prepared {
  const cached = prepared.get(scene);
  if (cached) return cached;
  const geo = geometry(ctx, scene);
  const result = { geo, lines: scene.lines.map((line) => layLine(ctx, line, geo)) };
  prepared.set(scene, result);
  return result;
}

/** The colours of this look, all made from the brand colour. `accent` is the colour things are drawn in on top of it. */
function paletteOf(ctx: Ctx, scene: Scene): Palette & { spot: Rgb } {
  const brand = readColor(ctx, scene.brand.accent, '#f0703a');
  const on = textOn(brand);
  return {
    bg: brand,
    accent: on,
    onAccent: brand,
    card: mix(brand, on, 0.12),
    line: mix(brand, on, 0.26),
    ink: on,
    muted: mix(brand, on, 0.74),
    callerBubble: mix(brand, on, 0.12),
    callerInk: on,
    spot: mix(brand, { r: 255, g: 255, b: 255 }, 0.86),
  };
}

/** Draws one moment of the video. `time` is in seconds from the start. */
export function drawStage(ctx: Ctx, scene: Scene, time: number, assets: Assets): void {
  const { geo, lines } = prepare(ctx, scene);
  const colors = paletteOf(ctx, scene);
  const t = Math.min(Math.max(0, time), scene.talk);
  const { width: W, height: H } = scene;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;

  // The brand colour, a little lighter around the agent and a little deeper at the edges.
  ctx.fillStyle = rgba(colors.bg);
  ctx.fillRect(0, 0, W, H);
  const light = ctx.createRadialGradient(geo.spot.cx, geo.spot.cy, 0, geo.spot.cx, geo.spot.cy, geo.spot.r * 2.6);
  light.addColorStop(0, 'rgba(255,255,255,0.18)');
  light.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  const edge = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.13)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);

  header(ctx, scene, t, geo, colors, assets);
  if (geo.headline) {
    ctx.font = font(700, geo.headline.size);
    ctx.fillStyle = rgba(colors.ink);
    geo.headline.rows.forEach((row, i) => ctx.fillText(row, geo.headline!.x, geo.headline!.y + geo.headline!.size * 0.82 + i * geo.headline!.leading));
  }
  agent(ctx, scene, t, geo, colors, assets);
  guest(ctx, scene, t, geo, colors, assets);
  words(ctx, scene, t, geo, colors, lines);
  footer(ctx, scene, t, geo, colors, assets);
  if (scene.outro > 0 && time > scene.talk) lastScreen(ctx, scene, time - scene.talk, colors, assets, colors.spot);
  ctx.restore();
}

function agent(ctx: Ctx, scene: Scene, t: number, geo: StageGeometry, colors: Palette & { spot: Rgb }, assets: Assets): void {
  const { cx, cy, r } = geo.spot;
  const on = presence(scene, 'agent', t);
  const level = loudness(scene, 'agent', t) * on;
  const listening = presence(scene, 'caller', t);

  // Rings that swell with the agent's voice.
  for (const [grow, strength] of [[r * 0.06 + level * r * 0.06, 0.5], [r * 0.15 + level * r * 0.1, 0.26], [r * 0.26 + level * r * 0.14, 0.12]] as const) {
    const alpha = strength * (0.25 + 0.75 * on) * (0.4 + 0.6 * level);
    ctx.beginPath();
    ctx.arc(cx, cy, r + grow, 0, Math.PI * 2);
    ctx.lineWidth = r * 0.022;
    ctx.strokeStyle = rgba(colors.spot, alpha);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = rgba(colors.spot);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (assets.agentPicture) {
    // A picture of the person's own fills the disc, and swells a little with the voice.
    const size = r * 2 * (1 + 0.03 * level);
    drawCover(ctx, assets.agentPicture, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
    ctx.textAlign = 'left';
    return;
  }
  // The floor it stands on.
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.66, r * 0.5, r * 0.085, 0, 0, Math.PI * 2);
  ctx.fill();
  if (assets.agent) {
    const picture = assets.agent.frames[blinking(t) ? 1 : 0][mouthFor(level)];
    const w = r * 1.5 * (1 + 0.025 * level);
    const h = w / assets.agent.aspect;
    const breath = Math.sin(t * 2.1) * r * 0.01;
    // It leans toward the other side a little while it listens.
    ctx.translate(cx, cy + r * 0.66);
    ctx.rotate(listening * 0.045);
    ctx.drawImage(picture, -w / 2, -h * 0.93 + breath, w, h);
  } else {
    ctx.fillStyle = rgba(colors.bg);
    ctx.font = font(700, r);
    ctx.textAlign = 'center';
    ctx.fillText((scene.brand.agentName.trim()[0] ?? 'A').toUpperCase(), cx, cy + r * 0.34);
  }
  ctx.restore();
  ctx.textAlign = 'left';
}

/** The other side: a small plain figure that lights up while they talk, or a mascot of its own if one was chosen. Nobody's real face. */
function guest(ctx: Ctx, scene: Scene, t: number, geo: StageGeometry, colors: Palette, assets: Assets): void {
  const { cx, cy, r } = geo.guest;
  const on = presence(scene, 'caller', t);
  const level = loudness(scene, 'caller', t) * on;
  const size = r * (1 + 0.1 * on);
  for (const [grow, strength] of [[r * 0.22 + level * r * 0.3, 0.5], [r * 0.5 + level * r * 0.55, 0.24]] as const) {
    const alpha = strength * on * (0.4 + 0.6 * level);
    if (alpha < 0.01) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, size + grow, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(3, r * 0.07);
    ctx.strokeStyle = rgba(colors.ink, alpha);
    ctx.stroke();
  }
  const mascot = assets.caller ?? null;
  const own = assets.callerPicture ?? null;
  ctx.beginPath();
  ctx.arc(cx, cy, size, 0, Math.PI * 2);
  ctx.fillStyle = rgba(mascot || own ? mix(colors.bg, { r: 255, g: 255, b: 255 }, 0.86) : colors.ink);
  ctx.fill();
  ctx.lineWidth = Math.max(4, r * 0.1);
  ctx.strokeStyle = rgba(colors.bg);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size - 2, 0, Math.PI * 2);
  ctx.clip();
  if (own) {
    drawCover(ctx, own, cx - size, cy - size, size * 2, size * 2);
    ctx.restore();
    return;
  }
  if (mascot) {
    const beat = t + 1.7;
    const picture = mascot.frames[blinking(beat) ? 1 : 0][mouthFor(level)];
    const w = size * 1.96;
    const h = w / mascot.aspect;
    ctx.drawImage(picture, cx - w / 2, cy - h * 0.614 + size * 0.05, w, h);
    ctx.restore();
    return;
  }
  ctx.fillStyle = rgba(mix(colors.ink, colors.bg, 0.55 + 0.45 * on));
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.2, size * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.76, size * 0.56, size * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function words(ctx: Ctx, scene: Scene, t: number, geo: StageGeometry, colors: Palette, lines: Laid[]): void {
  // The line being said, or the last one said.
  let index = -1;
  for (let i = 0; i < scene.lines.length; i++) if (scene.lines[i].start - 0.12 <= t) index = i;
  if (index < 0) return;
  const line = scene.lines[index];
  const laid = lines[index];
  const { cx, top, bottom, rows: perPage, label } = geo.words;
  const arrive = easeOut(clamp01((t - (line.start - 0.12)) / 0.22));
  // Once it has been said it steps back, so a long pause does not look like a frozen picture.
  const rest = 1 - 0.5 * clamp01((t - line.end - 0.7) / 0.5);
  const now = wordAt(line, t);

  // A line with more rows than fit is shown a page at a time: the page with the word being said.
  let page = 0;
  if (laid.rows.length > perPage) {
    let at = laid.rows.length - 1;
    for (let r = 0; r < laid.rows.length; r++) {
      if (laid.rows[r].words.some((placed) => (now ? placed.word === now : placed.word.start > t))) {
        at = now ? r : Math.max(0, r - (laid.rows[r].words[0].word.start > t ? 1 : 0));
        break;
      }
    }
    page = Math.floor(at / perPage);
  }
  const shown = laid.rows.slice(page * perPage, page * perPage + perPage);
  const lineHeight = Math.round(laid.size * 1.3);
  const block = label * 1.9 + shown.length * lineHeight;
  const y0 = Math.max(top, top + (bottom - top - block) / 2) + (1 - arrive) * 22;
  const agent = line.speaker === 'agent';

  ctx.save();
  ctx.globalAlpha = arrive * rest;

  // Who is talking: a dot and the name.
  ctx.font = font(600, label);
  const name = fitText(ctx, agent ? scene.brand.agentName : scene.brand.callerName, geo.words.width - label * 2);
  const nameWidth = ctx.measureText(name).width;
  const dot = label * 0.5;
  const left = cx - (nameWidth + dot + label * 0.45) / 2;
  ctx.beginPath();
  ctx.arc(left + dot / 2, y0 + label * 0.62, dot / 2, 0, Math.PI * 2);
  if (agent) {
    ctx.fillStyle = rgba(colors.ink);
    ctx.fill();
  } else {
    ctx.lineWidth = Math.max(2, label * 0.1);
    ctx.strokeStyle = rgba(colors.ink);
    ctx.stroke();
  }
  ctx.fillStyle = rgba(colors.muted);
  ctx.fillText(name, left + dot + label * 0.45, y0 + label * 0.95);

  ctx.font = font(600, laid.size);
  const pill = laid.size * 1.2;
  shown.forEach((row, r) => {
    const x0 = cx - row.width / 2;
    const rowTop = y0 + label * 1.9 + r * lineHeight;
    const baseline = rowTop + lineHeight * 0.5 + laid.size * 0.34;
    for (let k = 0; k < row.words.length; k++) {
      const placed = row.words[k];
      const x = x0 + placed.x;
      const said = spoken(placed.word, t);
      if (placed.word.bleep) {
        // Private words: one bar for the whole run, so not even the number of words shows.
        let end = k;
        while (end + 1 < row.words.length && row.words[end + 1].word.bleep) end++;
        const right = x0 + row.words[end].x + row.words[end].width;
        const bar = laid.size * 0.56;
        const strength = 0.4 + 0.6 * Math.max(...row.words.slice(k, end + 1).map((w) => spoken(w.word, t)));
        roundRect(ctx, Math.round(x), rowTop + (lineHeight - bar) / 2, Math.round(right - x), bar, bar * 0.28);
        ctx.fillStyle = rgba(colors.ink, strength * 0.85);
        ctx.fill();
        k = end;
        continue;
      }
      if (placed.word === now) {
        // The word being said right now: the colours swap.
        roundRect(ctx, x - laid.size * 0.16, rowTop + (lineHeight - pill) / 2, placed.width + laid.size * 0.32, pill, laid.size * 0.24);
        ctx.fillStyle = rgba(colors.ink);
        ctx.fill();
        ctx.fillStyle = rgba(colors.bg);
      } else ctx.fillStyle = rgba(colors.ink, 0.42 + 0.58 * said);
      ctx.fillText(placed.word.text, x, baseline, placed.width + 1);
    }
  });
  ctx.restore();
}
