/*
 * The paid plan: a license key from Polar (the payment service) unlocks it. The page asks Polar whether
 * the key is good; nothing else is sent, and no account is made here. The answer is kept in the browser's
 * own storage so a paying person is not asked again on every visit and can work without a connection.
 *
 * This runs in an open page, so someone who reads the code can switch the mark off without paying.
 * That is accepted: the key is for people who would rather pay than patch.
 */

export const LICENCE_KEY = 'chirpclip.licence.v1';

const DAY = 24 * 60 * 60 * 1000;
/** A stored key is asked about again after this long. */
export const RECHECK_AFTER = DAY;
/** Without a connection a key that was good stays good for this long, then the page wants to ask again. */
export const GOOD_WITHOUT_ASKING = 14 * DAY;
/** The longest text taken as a key. Polar's are far shorter. */
const LONGEST_KEY = 200;

/** Where and what to ask. The ids are public: they name the shop and the product, they open nothing. */
export interface Shop {
  /** `https://api.polar.sh`, or `https://sandbox-api.polar.sh` while testing. */
  api: string;
  organizationId: string;
  /** The benefit that stands for this product, so a key bought for something else does not count. */
  benefitId?: string;
}

/** A key that Polar said was good, and when it said so. */
export interface Licence {
  key: string;
  /** The key with most of it hidden, for showing on the page. */
  shown: string;
  /** When the key runs out (ISO time), or null if it does not. */
  expiresAt: string | null;
  /** When Polar last said yes, in milliseconds. */
  checkedAt: number;
}

export type Answer =
  | { state: 'good'; licence: Licence }
  /** Polar knows no such key for this product, or it was ended, switched off or has run out. */
  | { state: 'bad' }
  /** No answer: no connection, or Polar is down. Nothing is known about the key. */
  | { state: 'unreachable' };

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

/** What a person pasted, made ready to send: no spaces or line ends around or inside it. */
export function tidyKey(text: string): string {
  return text.replace(/\s+/g, '').slice(0, LONGEST_KEY);
}

/** Hides all but the last four characters. */
export function shownKey(key: string): string {
  return key.length <= 4 ? key : `····${key.slice(-4)}`;
}

/** Asks Polar about a key. Never throws: no answer is an answer too. */
export async function askAbout(key: string, shop: Shop, fetcher: Fetcher = fetch, now: number = Date.now()): Promise<Answer> {
  const tidy = tidyKey(key);
  if (!tidy) return { state: 'bad' };
  const body: Record<string, string> = { key: tidy, organization_id: shop.organizationId };
  if (shop.benefitId) body.benefit_id = shop.benefitId;
  let response: { status: number; json(): Promise<unknown> };
  try {
    response = await fetcher(`${shop.api.replace(/\/+$/, '')}/v1/customer-portal/license-keys/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { state: 'unreachable' };
  }
  // 404: not found, ended, switched off, run out, or for another product. 422: not something a key can be.
  if (response.status === 404 || response.status === 422) return { state: 'bad' };
  if (response.status !== 200) return { state: 'unreachable' };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { state: 'unreachable' };
  }
  if (typeof data !== 'object' || data === null) return { state: 'unreachable' };
  const from = data as Record<string, unknown>;
  if (from.status !== 'granted') return { state: 'bad' };
  // Polar was asked for this product; if it answers for another one, the key does not count.
  if (shop.benefitId && typeof from.benefit_id === 'string' && from.benefit_id !== shop.benefitId) return { state: 'bad' };
  const expiresAt = typeof from.expires_at === 'string' && !Number.isNaN(Date.parse(from.expires_at)) ? from.expires_at : null;
  if (expiresAt && Date.parse(expiresAt) <= now) return { state: 'bad' };
  const shown = typeof from.display_key === 'string' && from.display_key.length <= LONGEST_KEY ? from.display_key : shownKey(tidy);
  return { state: 'good', licence: { key: tidy, shown, expiresAt, checkedAt: now } };
}

/** Whether a stored key unlocks the paid plan right now. */
export function unlocked(licence: Licence | null, now: number = Date.now()): boolean {
  if (!licence) return false;
  if (licence.expiresAt && Date.parse(licence.expiresAt) <= now) return false;
  // A clock set back far enough would keep an old yes alive for ever; a yes from the future is not trusted.
  if (licence.checkedAt > now + DAY) return false;
  return now - licence.checkedAt < GOOD_WITHOUT_ASKING;
}

/** Whether it is time to ask Polar about a stored key again. */
export function dueForAsking(licence: Licence | null, now: number = Date.now()): boolean {
  return licence !== null && (now - licence.checkedAt >= RECHECK_AFTER || licence.checkedAt > now);
}

export function packLicence(licence: Licence): string {
  return JSON.stringify(licence);
}

/** Reads a stored licence. Anything that is not exactly what was stored counts as nothing. */
export function unpackLicence(text: string | null | undefined): Licence | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const from = raw as Record<string, unknown>;
  if (typeof from.key !== 'string' || !from.key || from.key.length > LONGEST_KEY || from.key !== tidyKey(from.key)) return null;
  if (typeof from.checkedAt !== 'number' || !Number.isFinite(from.checkedAt)) return null;
  const expiresAt = typeof from.expiresAt === 'string' && !Number.isNaN(Date.parse(from.expiresAt)) ? from.expiresAt : null;
  const shown = typeof from.shown === 'string' && from.shown.length <= LONGEST_KEY ? from.shown : shownKey(from.key);
  return { key: from.key, shown, expiresAt, checkedAt: from.checkedAt };
}
