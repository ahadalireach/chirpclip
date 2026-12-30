import { levelAt } from '../audio/pcm';
import { PRODUCT } from '../product';
import type { Speaker } from '../types';
import { drawCover, fitRows, fitText, font, mix, readColor, rgba, roundRect, textOn, type Ctx, type Rgb } from './kit';
import { layoutBubbles, spoken, stackAt, wordAt, type Bubble, type BubbleStyle } from './layout';
import { blinking, mouthFor, type MascotPictures } from './mascot';
import { clamp01, clock, easeInOut, loudness, presence, type Scene } from './scene';

/*
 * The "call" layout: who is talking at the top (two faces and a waveform), what they say below
 * (bubbles with the spoken word lit), a progress bar at the bottom. Night and Paper are this layout
 * in two sets of colours.
 */

/** Pictures a template can use. Any of them may be missing. */
export interface Assets {
  /** The agent's face in all its states. */
  agent: MascotPictures | null;
  /** The small mascot next to the product name. */
  mark: MascotPictures | null;
  /** The brand's logo. */
  logo: CanvasImageSource | null;
  /** A face for the other side, when the person chose a mascot for it. Without one a plain figure is drawn. */
  caller?: MascotPictures | null;
  /** A picture of the person's own for the agent or for the other side. It takes the place of the mascot or the figure. */
  agentPicture?: CanvasImageSource | null;
  callerPicture?: CanvasImageSource | null;
}

export interface Theme {
  bg: string;
  /** Faces and the timer sit on this. */
  card: string;
  line: string;
  ink: string;
  muted: string;
  callerBubble: string;
  callerInk: string;
  /** How strong the colour glow behind the speaker is, 0 to 1. */
  glow: number;
}

interface Disc {
  cx: number;
  cy: number;
  r: number;
}

export interface Geometry {
  side: number;
  header: { y: number; logo: number; name: number; tag: number; width: number };
  timer: { right: number; y: number; h: number; size: number };
  headline: { x: number; y: number; size: number; leading: number; rows: string[] } | null;
  agent: Disc;
  caller: Disc;
  names: { size: number; role: number };
  wave: { x: number; y: number; w: number; h: number };
  bubbles: { x: number; w: number; top: number; bottom: number };
  style: BubbleStyle;
  text: number;
  label: number;
  progress: { x: number; y: number; w: number; h: number };
  footer: { y: number; size: number };
}

interface Prepared {
  geo: Geometry;
  bubbles: Bubble[];
}

const prepared = new WeakMap<Scene, Prepared>();

function geometry(ctx: Ctx, scene: Scene): Geometry {
  const W = scene.width;
  const text = scene.brand.headline;
  const headlineFor = (x: number, y: number, width: number, rows: number, size: number, smallest: number) => {
    if (!text) return null;
    const fit = fitRows(ctx, text, width, rows, size, smallest, (s) => (ctx.font = font(700, s)));
    return { x, y, size: fit.size, leading: Math.round(fit.size * 1.14), rows: fit.rows };
  };

  if (scene.format === 'wide') {
    const side = 88;
    const column = 600;
    const headline = headlineFor(side, 214, column, 3, 58, 42);
    const r = 104;
    const cy = headline ? Math.max(headline.y + headline.rows.length * headline.leading + 40 + r, 520) : 450;
    const width = W - side - 800;
    return {
      side,
      header: { y: 76, logo: 72, name: 33, tag: 24, width: column },
      timer: { right: W - side, y: 82, h: 60, size: 30 },
      headline,
      agent: { cx: side + column / 2 - 156, cy, r },
      caller: { cx: side + column / 2 + 156, cy, r },
      names: { size: 30, role: 23 },
      wave: { x: side, y: cy + r + 142, w: column, h: 84 },
      bubbles: { x: 800, w: width, top: 84, bottom: 902 },
      style: { maxWidth: Math.round(width * 0.8), padX: 34, padY: 24, lineHeight: 60, gap: 16, turnGap: 62 },
      text: 44,
      label: 26,
      progress: { x: side, y: 972, w: W - side * 2, h: 8 },
      footer: { y: 1034, size: 24 },
    };
  }

  if (scene.format === 'square') {
    const side = 56;
    const headline = headlineFor(side, 132, W - side * 2, 2, 46, 36);
    const top = headline ? headline.y + headline.rows.length * headline.leading + 22 : 142;
    const r = 72;
    const cy = top + r + 8;
    const agent = { cx: side + r + 4, cy, r };
    const caller = { cx: W - side - r - 4, cy, r };
    const from = agent.cx + r + 40;
    const width = W - side * 2;
    return {
      side,
      header: { y: 44, logo: 62, name: 30, tag: 22, width: W - side * 2 - 190 },
      timer: { right: W - side, y: 48, h: 54, size: 27 },
      headline,
      agent,
      caller,
      names: { size: 25, role: 0 },
      wave: { x: from, y: cy - 48, w: caller.cx - r - 40 - from, h: 96 },
      bubbles: { x: side, w: width, top: cy + r + 94, bottom: 946 },
      style: { maxWidth: Math.round(width * 0.84), padX: 30, padY: 20, lineHeight: 52, gap: 14, turnGap: 54 },
      text: 38,
      label: 23,
      progress: { x: side, y: 984, w: width, h: 7 },
      footer: { y: 1040, size: 22 },
    };
  }

  const side = 72;
  const width = W - side * 2;
  const headline = headlineFor(side, 250, width, 3, 66, 48);
  const top = headline ? headline.y + headline.rows.length * headline.leading + 48 : 262;
  const r = headline ? 116 : 134;
  const cy = top + r + 22;
  const waveY = cy + r + 150;
  return {
    side,
    header: { y: 110, logo: 76, name: 34, tag: 25, width: width - 200 },
    timer: { right: W - side, y: 118, h: 60, size: 30 },
    headline,
    agent: { cx: W / 2 - 205, cy, r },
    caller: { cx: W / 2 + 205, cy, r },
    names: { size: 32, role: 24 },
    wave: { x: side, y: waveY, w: width, h: 92 },
    bubbles: { x: side, w: width, top: waveY + 92 + 40, bottom: 1668 },
    style: { maxWidth: Math.round(width * 0.82), padX: 34, padY: 24, lineHeight: 60, gap: 16, turnGap: 62 },
    text: 44,
    label: 26,
    progress: { x: side, y: 1738, w: width, h: 8 },
    footer: { y: 1806, size: 24 },
  };
}

function prepare(ctx: Ctx, scene: Scene): Prepared {
  const cached = prepared.get(scene);
  if (cached) return cached;
  const geo = geometry(ctx, scene);
  ctx.font = font(500, geo.text);
  const bubbles = layoutBubbles(scene.lines, (t) => ctx.measureText(t).width, geo.style);
  const result = { geo, bubbles };
  prepared.set(scene, result);
  return result;
}

export interface Palette {
  accent: Rgb;
  onAccent: Rgb;
  bg: Rgb;
  card: Rgb;
  line: Rgb;
  ink: Rgb;
  muted: Rgb;
  callerBubble: Rgb;
  callerInk: Rgb;
}

function paletteOf(ctx: Ctx, scene: Scene, theme: Theme): Palette {
  const accent = readColor(ctx, scene.brand.accent, '#f0703a');
  return {
    accent,
    onAccent: textOn(accent),
    bg: readColor(ctx, theme.bg, '#151411'),
    card: readColor(ctx, theme.card, '#211f1b'),
    line: readColor(ctx, theme.line, '#34322d'),
    ink: readColor(ctx, theme.ink, '#eeece5'),
    muted: readColor(ctx, theme.muted, '#aeaba0'),
    callerBubble: readColor(ctx, theme.callerBubble, '#2a2823'),
    callerInk: readColor(ctx, theme.callerInk, '#eeece5'),
  };
}

/** Draws one moment of the video. `time` is in seconds from the start. */
export function drawCall(ctx: Ctx, scene: Scene, time: number, assets: Assets, theme: Theme): void {
  const { geo, bubbles } = prepare(ctx, scene);
  const colors = paletteOf(ctx, scene, theme);
  const t = Math.min(Math.max(0, time), scene.talk);
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;

  background(ctx, scene, t, geo, colors, theme);
  header(ctx, scene, t, geo, colors, assets);
  if (geo.headline) {
    ctx.font = font(700, geo.headline.size);
    ctx.fillStyle = rgba(colors.ink);
    geo.headline.rows.forEach((row, i) => ctx.fillText(row, geo.headline!.x, geo.headline!.y + geo.headline!.size * 0.82 + i * geo.headline!.leading));
  }
  face(ctx, scene, t, geo, colors, assets, 'agent');
  face(ctx, scene, t, geo, colors, assets, 'caller');
  wave(ctx, scene, t, geo, colors);
  captions(ctx, scene, t, geo, colors, bubbles);
  footer(ctx, scene, t, geo, colors, assets);
  if (scene.outro > 0 && time > scene.talk) lastScreen(ctx, scene, time - scene.talk, colors, assets);
  ctx.restore();
}

function background(ctx: Ctx, scene: Scene, t: number, geo: Geometry, colors: Palette, theme: Theme): void {
  ctx.fillStyle = rgba(colors.bg);
  ctx.fillRect(0, 0, scene.width, scene.height);
  // A soft glow that leans toward whoever is talking.
  const agent = presence(scene, 'agent', t);
  const caller = presence(scene, 'caller', t);
  const lean = agent + caller > 0 ? caller / (agent + caller) : 0.5;
  const x = geo.agent.cx + (geo.caller.cx - geo.agent.cx) * lean;
  const radius = Math.max(scene.width, scene.height) * 0.62;
  const glow = ctx.createRadialGradient(x, geo.agent.cy, 0, x, geo.agent.cy, radius);
  const tint = mix(colors.accent, colors.ink, lean * 0.7);
  glow.addColorStop(0, rgba(tint, theme.glow * (0.75 + 0.25 * Math.max(agent, caller))));
  glow.addColorStop(1, rgba(tint, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, scene.width, scene.height);
}

export function header(ctx: Ctx, scene: Scene, t: number, geo: Pick<Geometry, 'side' | 'header' | 'timer'>, colors: Palette, assets: Assets): void {
  const { y, logo, name, tag, width } = geo.header;
  const x = geo.side;
  // The logo, or the first letter of the name on the brand colour.
  ctx.save();
  roundRect(ctx, x, y, logo, logo, logo * 0.26);
  ctx.clip();
  if (assets.logo) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, logo, logo);
    drawCover(ctx, assets.logo, x, y, logo, logo);
  } else {
    ctx.fillStyle = rgba(colors.accent);
    ctx.fillRect(x, y, logo, logo);
    ctx.fillStyle = rgba(colors.onAccent);
    ctx.font = font(700, logo * 0.56);
    ctx.textAlign = 'center';
    ctx.fillText((scene.brand.name.trim()[0] ?? '•').toUpperCase(), x + logo / 2, y + logo * 0.7);
  }
  ctx.restore();

  const textX = x + logo + 20;
  const room = width - logo - 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = rgba(colors.ink);
  ctx.font = font(600, name);
  const hasTag = scene.brand.tagline.length > 0;
  ctx.fillText(fitText(ctx, scene.brand.name, room), textX, hasTag ? y + logo * 0.42 : y + logo * 0.5 + name * 0.34);
  if (hasTag) {
    ctx.fillStyle = rgba(colors.muted);
    ctx.font = font(400, tag);
    ctx.fillText(fitText(ctx, scene.brand.tagline, room), textX, y + logo * 0.42 + tag * 1.4);
  }

  // The clock. Each digit gets the same room, so the time doesn't wobble as it counts.
  const timer = geo.timer;
  const label = clock(t);
  ctx.font = font(500, timer.size);
  const digit = ctx.measureText('0').width;
  const colon = ctx.measureText(':').width + 2;
  const textWidth = [...label].reduce((sum, ch) => sum + (ch === ':' ? colon : digit), 0);
  const dot = timer.size * 0.36;
  const padding = timer.h * 0.42;
  const w = padding * 2 + dot + 14 + textWidth;
  const left = timer.right - w;
  roundRect(ctx, left, timer.y, w, timer.h, timer.h / 2);
  ctx.fillStyle = rgba(colors.card, 0.92);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(colors.line);
  ctx.stroke();
  ctx.fillStyle = `rgba(255,90,82,${0.6 + 0.4 * Math.sin(t * 3.2) ** 2})`;
  ctx.beginPath();
  ctx.arc(left + padding + dot / 2, timer.y + timer.h / 2, dot / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(colors.ink);
  ctx.textAlign = 'center';
  let cursor = left + padding + dot + 14;
  for (const ch of label) {
    const cell = ch === ':' ? colon : digit;
    ctx.fillText(ch, cursor + cell / 2, timer.y + timer.h / 2 + timer.size * 0.35);
    cursor += cell;
  }
  ctx.textAlign = 'left';
}

function face(ctx: Ctx, scene: Scene, t: number, geo: Geometry, colors: Palette, assets: Assets, speaker: Speaker): void {
  const disc = speaker === 'agent' ? geo.agent : geo.caller;
  const on = presence(scene, speaker, t);
  const level = loudness(scene, speaker, t) * on;
  const tone = speaker === 'agent' ? colors.accent : colors.ink;
  const r = disc.r * (1 + 0.035 * on);
  const { cx, cy } = disc;

  // Rings that swell with the voice.
  for (const [grow, strength] of [[12 + level * 20, 0.45], [28 + level * 38, 0.2]] as const) {
    const alpha = strength * on * (0.35 + 0.65 * level);
    if (alpha < 0.01) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, r + grow, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = rgba(tone, alpha);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = rgba(colors.card);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.clip();
  const mascot = speaker === 'agent' ? assets.agent : (assets.caller ?? null);
  const own = (speaker === 'agent' ? assets.agentPicture : assets.callerPicture) ?? null;
  if (own) {
    // A picture cannot open its mouth, so it swells a little with the voice instead.
    const size = (r - 3) * 2 * (1 + 0.04 * level);
    drawCover(ctx, own, cx - size / 2, cy - size / 2, size, size);
  } else if (mascot) {
    // The two blink and breathe a little apart, so they do not move like one.
    const beat = speaker === 'agent' ? t : t + 1.7;
    const picture = mascot.frames[blinking(beat) ? 1 : 0][mouthFor(level)];
    const w = r * 1.96;
    const h = w / mascot.aspect;
    const breath = Math.sin(beat * 2.1) * r * 0.012;
    // The body's middle sits a little under the middle of the picture, so there is room for a hat on top.
    ctx.drawImage(picture, cx - w / 2, cy - h * 0.614 + r * 0.05 + breath, w, h);
  } else if (speaker === 'agent') {
    ctx.fillStyle = rgba(colors.accent);
    ctx.font = font(700, r * 0.9);
    ctx.textAlign = 'center';
    ctx.fillText((scene.brand.agentName.trim()[0] ?? 'A').toUpperCase(), cx, cy + r * 0.32);
  } else {
    // A plain person: nobody's real face or name.
    ctx.fillStyle = rgba(mix(colors.card, colors.ink, 0.5 + 0.2 * on));
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.2, r * 0.27, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.74, r * 0.56, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = rgba(mix(colors.line, tone, 0.25 + 0.75 * on));
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = rgba(mix(colors.muted, colors.ink, 0.35 + 0.65 * on));
  ctx.font = font(600, geo.names.size);
  const name = speaker === 'agent' ? scene.brand.agentName : scene.brand.callerName;
  const room = geo.caller.cx - geo.agent.cx - 24;
  const nameY = disc.cy + disc.r + geo.names.size * 1.75 + 22;
  ctx.fillText(fitText(ctx, name, room), cx, nameY);
  if (geo.names.role) {
    ctx.fillStyle = rgba(colors.muted);
    ctx.font = font(400, geo.names.role);
    ctx.fillText(speaker === 'agent' ? 'Voice agent' : 'On the phone', cx, nameY + geo.names.role * 1.5);
  }
  ctx.textAlign = 'left';
}

/** The call as a scrolling waveform: what was said on the left, what is coming on the right. */
function wave(ctx: Ctx, scene: Scene, t: number, geo: Geometry, colors: Palette): void {
  const { x, y, w, h } = geo.wave;
  const span = w > 800 ? 4.5 : 3.2;
  const step = 0.09;
  const perSecond = w / (span * 2);
  const middle = x + w / 2;
  const bar = Math.max(3, perSecond * step * 0.56);
  const level = (speaker: Speaker, at: number) => {
    const peak = scene.peaks[speaker];
    if (!(peak > 0)) return 0;
    const env = scene.levels[speaker];
    const v = Math.max(levelAt(env, at - step / 3), levelAt(env, at), levelAt(env, at + step / 3));
    return Math.min(1, Math.sqrt(v / peak));
  };
  for (let k = Math.ceil((t - span) / step); k <= Math.floor((t + span) / step); k++) {
    const at = k * step;
    if (at < 0 || at > scene.talk) continue;
    const agent = level('agent', at);
    const caller = level('caller', at);
    const loud = Math.max(agent, caller);
    const edge = clamp01((span - Math.abs(at - t)) / 0.9);
    const past = at <= t;
    const tone = loud < 0.06 ? colors.muted : agent >= caller ? colors.accent : colors.ink;
    const height = Math.max(bar, loud * h);
    ctx.fillStyle = rgba(tone, edge * (past ? (loud < 0.06 ? 0.5 : 1) : 0.3));
    roundRect(ctx, middle + (at - t) * perSecond - bar / 2, y + (h - height) / 2, bar, height, bar / 2);
    ctx.fill();
  }
  ctx.fillStyle = rgba(colors.ink, 0.55);
  roundRect(ctx, middle - 1.5, y - 8, 3, h + 16, 1.5);
  ctx.fill();
}

function captions(ctx: Ctx, scene: Scene, t: number, geo: Geometry, colors: Palette, bubbles: Bubble[]): void {
  const region = geo.bubbles;
  const { padX, padY, lineHeight } = geo.style;
  ctx.save();
  for (const item of stackAt(bubbles, t, region)) {
    const { bubble, top, alpha } = item;
    const agent = bubble.line.speaker === 'agent';
    const left = agent ? region.x : region.x + region.w - bubble.width;
    const fill = agent ? colors.accent : colors.callerBubble;
    const ink = agent ? colors.onAccent : colors.callerInk;
    ctx.globalAlpha = alpha;

    if (bubble.opens) {
      ctx.font = font(600, geo.label);
      ctx.fillStyle = rgba(colors.muted);
      ctx.textAlign = agent ? 'left' : 'right';
      ctx.fillText(agent ? scene.brand.agentName : scene.brand.callerName, agent ? left + 6 : left + bubble.width - 6, top - geo.label * 0.62);
      ctx.textAlign = 'left';
    }

    roundRect(ctx, left, top, bubble.width, bubble.height, agent ? [30, 30, 30, 10] : [30, 30, 10, 30]);
    ctx.fillStyle = rgba(fill);
    ctx.fill();
    if (!agent) {
      // A thin edge, so a white bubble still stands out on a light page.
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba(colors.line);
      ctx.stroke();
    }

    const now = item.current ? wordAt(bubble.line, t) : null;
    ctx.font = font(500, geo.text);
    const strength = (index: number) => 0.5 + 0.5 * (item.current ? spoken(bubble.words[index].word, t) : 1);
    for (let k = 0; k < bubble.words.length; k++) {
      const placed = bubble.words[k];
      const wx = left + padX + placed.x;
      const rowTop = top + padY + placed.row * lineHeight;
      if (placed.word.bleep) {
        // Private words: one bar where the letters would be, for the whole run, so not even the number of words shows.
        let end = k;
        while (end + 1 < bubble.words.length && bubble.words[end + 1].word.bleep && bubble.words[end + 1].row === placed.row) end++;
        const right = left + padX + bubble.words[end].x + bubble.words[end].width;
        const bar = geo.text * 0.56;
        const barTop = rowTop + (lineHeight - bar) / 2;
        ctx.save();
        roundRect(ctx, wx, barTop, right - wx, bar, 9);
        ctx.clip();
        for (let m = k; m <= end; m++) {
          const from = left + padX + bubble.words[m].x;
          const to = m < end ? left + padX + bubble.words[m + 1].x : right;
          ctx.fillStyle = rgba(ink, strength(m) * 0.8);
          // Whole pixels, so the parts of the bar meet without a seam.
          ctx.fillRect(Math.round(from), barTop - 1, Math.round(to) - Math.round(from), bar + 2);
        }
        ctx.restore();
        k = end;
        continue;
      }
      const isNow = now === placed.word;
      if (isNow) {
        // The word being said right now.
        const pill = geo.text * 1.24;
        roundRect(ctx, wx - 9, rowTop + (lineHeight - pill) / 2, placed.width + 18, pill, 12);
        ctx.fillStyle = agent ? rgba(colors.onAccent, 0.2) : rgba(colors.accent);
        ctx.fill();
      }
      ctx.fillStyle = rgba(isNow && !agent ? colors.onAccent : ink, strength(k));
      ctx.fillText(placed.word.text, wx, rowTop + lineHeight * 0.5 + geo.text * 0.34, placed.width + 1);
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

export function footer(ctx: Ctx, scene: Scene, t: number, geo: Pick<Geometry, 'progress' | 'footer'>, colors: Palette, assets: Assets): void {
  const { x, y, w, h } = geo.progress;
  const done = scene.talk > 0 ? clamp01(t / scene.talk) : 0;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = rgba(colors.line);
  ctx.fill();
  if (done > 0) {
    roundRect(ctx, x, y, Math.max(h, w * done), h, h / 2);
    ctx.fillStyle = rgba(colors.accent);
    ctx.fill();
  }
  const marked = scene.showJumps && scene.jumps.length > 0 && scene.talk > 0;
  if (marked) {
    // A small notch wherever a pause was shortened.
    ctx.fillStyle = rgba(colors.bg);
    for (const jump of scene.jumps) ctx.fillRect(x + (jump.at / scene.talk) * w - 2, y - 3, 4, h + 6);
  }

  ctx.font = font(400, geo.footer.size);
  ctx.fillStyle = rgba(colors.muted, 0.9);
  if (marked) ctx.fillText('Pauses shortened', x, geo.footer.y);
  if (scene.watermark) watermark(ctx, x + w, geo.footer.y, geo.footer.size, colors, assets);
}

/** "made with ..." ending at `right`. */
function watermark(ctx: Ctx, right: number, baseline: number, size: number, colors: Palette, assets: Assets): void {
  const label = `made with ${PRODUCT.toLowerCase()}`;
  ctx.font = font(500, size);
  ctx.textAlign = 'right';
  ctx.fillStyle = rgba(colors.muted, 0.95);
  ctx.fillText(label, right, baseline);
  if (assets.mark) {
    const height = size * 1.5;
    const width = height * assets.mark.aspect;
    ctx.drawImage(assets.mark.frames[0][0], right - ctx.measureText(label).width - width - 8, baseline - height * 0.82, width, height);
  }
  ctx.textAlign = 'left';
}

/** The last screen: who this was and what to do next. With `spot`, the agent stands on a disc of that colour. */
export function lastScreen(ctx: Ctx, scene: Scene, since: number, colors: Palette, assets: Assets, spot?: Rgb): void {
  const { width: W, height: H } = scene;
  const show = easeInOut(since / 0.45);
  ctx.save();
  ctx.globalAlpha = show;
  ctx.fillStyle = rgba(colors.bg);
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.6);
  glow.addColorStop(0, rgba(spot ?? colors.accent, 0.2));
  glow.addColorStop(1, rgba(spot ?? colors.accent, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const unit = Math.min(W, H) / 1080;
  const rise = (1 - show) * 30 * unit;
  const hasCta = scene.brand.cta.length > 0;
  let y = H / 2 - (hasCta ? 250 : 190) * unit + rise;
  ctx.textAlign = 'center';

  if (assets.agentPicture) {
    const r = 150 * unit;
    const hop = Math.abs(Math.sin(since * 4.2)) * 10 * unit * clamp01(1.4 - since);
    if (spot) {
      ctx.beginPath();
      ctx.arc(W / 2, y + r, 196 * unit, 0, Math.PI * 2);
      ctx.fillStyle = rgba(spot);
      ctx.fill();
      y += 20 * unit;
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, y + r - hop, r, 0, Math.PI * 2);
    ctx.clip();
    drawCover(ctx, assets.agentPicture, W / 2 - r, y - hop, r * 2, r * 2);
    ctx.restore();
    y += r * 2 + (spot ? 70 : 34) * unit;
  } else if (assets.agent) {
    const w = 300 * unit;
    const h = w / assets.agent.aspect;
    const hop = Math.abs(Math.sin(since * 4.2)) * 10 * unit * clamp01(1.4 - since);
    if (spot) {
      ctx.beginPath();
      ctx.arc(W / 2, y + h * 0.5, 196 * unit, 0, Math.PI * 2);
      ctx.fillStyle = rgba(spot);
      ctx.fill();
      y += 20 * unit;
    }
    ctx.drawImage(assets.agent.frames[blinking(since) ? 1 : 0][since < 1.2 ? 2 : 0], W / 2 - w / 2, y - hop, w, h);
    y += h + (spot ? 70 : 34) * unit;
  } else y += 120 * unit;

  ctx.fillStyle = rgba(colors.ink);
  const title = fitRows(ctx, scene.brand.name, W - 160 * unit, 2, Math.round(76 * unit), Math.round(48 * unit), (s) => (ctx.font = font(700, s)));
  for (const row of title.rows) {
    y += title.size;
    ctx.fillText(row, W / 2, y);
    y += title.size * 0.14;
  }
  if (scene.brand.tagline) {
    y += 46 * unit;
    ctx.fillStyle = rgba(colors.muted);
    ctx.font = font(400, Math.round(34 * unit));
    ctx.fillText(fitText(ctx, scene.brand.tagline, W - 160 * unit), W / 2, y);
  }
  if (hasCta) {
    y += 50 * unit;
    const size = Math.round(40 * unit);
    ctx.font = font(600, size);
    const label = fitText(ctx, scene.brand.cta, W - 260 * unit);
    const w = ctx.measureText(label).width + 84 * unit;
    const h = size * 2.1;
    roundRect(ctx, W / 2 - w / 2, y, w, h, h / 2);
    ctx.fillStyle = rgba(colors.accent);
    ctx.fill();
    ctx.fillStyle = rgba(colors.onAccent);
    ctx.fillText(label, W / 2, y + h / 2 + size * 0.34);
  }
  ctx.textAlign = 'left';
  if (scene.watermark) {
    const size = Math.round(26 * unit);
    ctx.font = font(500, size);
    const label = `made with ${PRODUCT.toLowerCase()}`;
    const half = ctx.measureText(label).width / 2 + (assets.mark ? size * 0.9 : 0);
    watermark(ctx, W / 2 + half, H - 90 * unit, size, colors, assets);
  }
  ctx.restore();
}
