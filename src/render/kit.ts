/* Small drawing helpers shared by the templates. Browser canvas only; nothing here keeps state. */

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const SANS = "'Space Grotesk', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function font(weight: number, size: number): string {
  return `${weight} ${size}px ${SANS}`;
}

/** A rounded box. `radius` is one number or [top-left, top-right, bottom-right, bottom-left]. */
export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number | [number, number, number, number]): void {
  const limit = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = (typeof radius === 'number' ? [radius, radius, radius, radius] : radius).map((r) => Math.max(0, Math.min(r, limit)));
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Reads "#rgb", "#rrggbb" and "rgb(r, g, b)". Anything else gives null. */
export function parseColor(text: string): Rgb | null {
  const value = text.trim().toLowerCase();
  let m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
  if (m) return { r: parseInt(m[1] + m[1], 16), g: parseInt(m[2] + m[2], 16), b: parseInt(m[3] + m[3], 16) };
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(value);
  if (m) return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(value);
  if (m) return { r: Math.round(Number(m[1])), g: Math.round(Number(m[2])), b: Math.round(Number(m[3])) };
  return null;
}

/**
 * Any CSS colour as red, green and blue. The canvas itself does the reading, so names ("tomato") and
 * hsl() work too. A colour the browser does not know gives the fallback.
 */
export function readColor(ctx: Ctx, color: string, fallback: string): Rgb {
  const direct = parseColor(color);
  if (direct) return direct;
  const before = ctx.fillStyle;
  ctx.fillStyle = '#010203';
  ctx.fillStyle = color;
  const read = String(ctx.fillStyle);
  ctx.fillStyle = before;
  const parsed = read === '#010203' ? null : parseColor(read);
  return parsed ?? parseColor(fallback) ?? { r: 240, g: 112, b: 58 };
}

export function rgba(color: Rgb, alpha = 1): string {
  return `rgba(${color.r},${color.g},${color.b},${alpha})`;
}

/** Between two colours: 0 gives `a`, 1 gives `b`. */
export function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  const t = Math.min(1, Math.max(0, amount));
  return { r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t) };
}

/** How bright a colour looks, 0 (black) to 1 (white). */
export function luminance(color: Rgb): number {
  const part = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * part(color.r) + 0.7152 * part(color.g) + 0.0722 * part(color.b);
}

/** Contrast between two colours, 1 (none) to 21 (black on white). 4.5 is the usual minimum for text. */
export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Dark or light text, whichever reads better on a background. */
export function textOn(background: Rgb, dark: Rgb = { r: 27, g: 26, b: 23 }, light: Rgb = { r: 255, g: 255, b: 255 }): Rgb {
  return contrast(background, dark) >= contrast(background, light) ? dark : light;
}

/** Breaks text into rows no wider than `width`. Words longer than a row stay whole on their own row. */
export function wrapText(ctx: Ctx, text: string, width: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(next).width > width) {
      rows.push(row);
      row = word;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}

/** Text cut to fit a width, with "…" when something had to go. */
export function fitText(ctx: Ctx, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/**
 * The largest size from `size` down to `smallest` at which `text` fits in `maxRows` rows of `width`.
 * `setFont` puts the font for a size on the canvas. The last row is cut with "…" when even the smallest size is too big.
 */
export function fitRows(ctx: Ctx, text: string, width: number, maxRows: number, size: number, smallest: number, setFont: (size: number) => void): { rows: string[]; size: number } {
  let current = size;
  for (;;) {
    setFont(current);
    const rows = wrapText(ctx, text, width);
    if (rows.length <= maxRows || current <= smallest) {
      if (rows.length <= maxRows) return { rows: balance(ctx, text, width, rows), size: current };
      const kept = rows.slice(0, maxRows);
      kept[maxRows - 1] = fitText(ctx, `${kept[maxRows - 1]} ${rows.slice(maxRows).join(' ')}`, width);
      return { rows: kept, size: current };
    }
    current = Math.max(smallest, Math.round(current * 0.92));
  }
}

/** The same number of rows, but of even length: no single word left alone on the last row. */
function balance(ctx: Ctx, text: string, width: number, rows: string[]): string[] {
  if (rows.length < 2) return rows;
  let low = Math.max(...text.split(/\s+/).map((word) => ctx.measureText(word).width));
  let high = width;
  let best = rows;
  for (let i = 0; i < 12 && high - low > 2; i++) {
    const middle = (low + high) / 2;
    const tried = wrapText(ctx, text, middle);
    if (tried.length <= rows.length) {
      best = tried;
      high = middle;
    } else low = middle;
  }
  return best;
}

/** Draws a picture so it covers a box, cropping what sticks out. */
export function drawCover(ctx: Ctx, image: CanvasImageSource, x: number, y: number, w: number, h: number): void {
  const iw = (image as { width: number }).width || w;
  const ih = (image as { height: number }).height || h;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
