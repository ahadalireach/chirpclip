import { MODELS } from '../asr/models';
import { DEFAULT_BRAND, FORMATS, type Brand, type Format } from '../render/scene';
import type { Settings } from './project';

/*
 * The brand kit: what a person set up once and wants back on the next visit (names, colour, look, size,
 * logo, speech model). Kept as text in the browser's own storage; nothing is sent anywhere.
 * Whatever comes back from storage is checked piece by piece, so an old or broken entry can never break the page.
 */

export const KIT_KEY = 'chirpclip.kit.v1';
/** The longest a text of the kit may be, and the largest logo (as text) that is kept. */
const LONGEST_TEXT = 120;
export const LARGEST_LOGO = 400_000;

export interface Kit {
  brand: Brand;
  template: string;
  format: Format;
  pauses: Settings['pauses'];
  callerFace: Settings['callerFace'];
  cover: Settings['cover'];
  /** Place of the speech model in the list. */
  model: number;
  /** The logo as a `data:image/...` address, or null. */
  logo: string | null;
  /** A picture of the person's own for the agent and for the other side, as `data:image/...` addresses, or null. */
  agentPicture: string | null;
  callerPicture: string | null;
}

export function packKit(settings: Settings, model: number, logo: string | null, pictures: { agent?: string | null; caller?: string | null } = {}): string {
  const small = (picture: string | null | undefined) => (picture && picture.length <= LARGEST_LOGO ? picture : null);
  const kit: Kit = { brand: settings.brand, template: settings.template, format: settings.format, pauses: settings.pauses, callerFace: settings.callerFace, cover: settings.cover, model, logo: small(logo), agentPicture: small(pictures.agent), callerPicture: small(pictures.caller) };
  return JSON.stringify(kit);
}

/** Reads a stored kit. Returns only the parts that are sound; `looks` are the ids of the looks that exist. */
export function unpackKit(text: string | null | undefined, looks: string[]): Partial<Kit> {
  if (!text) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null) return {};
  const from = raw as Record<string, unknown>;
  const kit: Partial<Kit> = {};

  if (typeof from.brand === 'object' && from.brand !== null) {
    const stored = from.brand as Record<string, unknown>;
    const brand: Brand = { ...DEFAULT_BRAND };
    for (const key of Object.keys(DEFAULT_BRAND) as (keyof Brand)[]) {
      const value = stored[key];
      if (typeof value !== 'string') continue;
      if (key === 'accent') {
        if (/^#[0-9a-f]{6}$/i.test(value)) brand.accent = value;
      } else brand[key] = value.slice(0, LONGEST_TEXT);
    }
    kit.brand = brand;
  }
  if (typeof from.template === 'string' && looks.includes(from.template)) kit.template = from.template;
  if (typeof from.format === 'string' && from.format in FORMATS) kit.format = from.format as Format;
  if (from.pauses === 'keep' || from.pauses === 'natural' || from.pauses === 'tight') kit.pauses = from.pauses;
  if (from.callerFace === 'figure' || from.callerFace === 'mascot') kit.callerFace = from.callerFace;
  if (typeof from.model === 'number' && Number.isInteger(from.model) && from.model >= 0 && from.model < MODELS.length) kit.model = from.model;
  if (from.cover === 'tone' || from.cover === 'silence') kit.cover = from.cover;
  for (const key of ['logo', 'agentPicture', 'callerPicture'] as const) {
    const value = from[key];
    if (value === null) kit[key] = null;
    else if (typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length <= LARGEST_LOGO) kit[key] = value;
  }
  return kit;
}
