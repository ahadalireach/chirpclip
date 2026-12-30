import { describe, expect, it } from 'vitest';
import { askAbout, dueForAsking, GOOD_WITHOUT_ASKING, packLicence, RECHECK_AFTER, shownKey, tidyKey, unlocked, unpackLicence, type Licence, type Shop } from '../src/app/licence';

const SHOP: Shop = { api: 'https://sandbox-api.polar.sh/', organizationId: 'org-1', benefitId: 'benefit-1' };
const NOW = Date.parse('2027-01-10T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

/** A stand-in for Polar: remembers what it was asked and answers as told. */
function polar(status: number, body: unknown = {}) {
  const asked: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fetcher = async (url: string, init: { method: string; headers: Record<string, string>; body: string }) => {
    asked.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { status, json: async () => body };
  };
  return { asked, fetcher };
}

const granted = { status: 'granted', benefit_id: 'benefit-1', display_key: '****-7F2A', expires_at: null, customer: { email: 'someone@example.com' } };

describe('asking Polar about a key', () => {
  it('sends the key, the shop and the product, and nothing else', async () => {
    const { asked, fetcher } = polar(200, granted);
    await askAbout('  CHIRP-1234 \n', SHOP, fetcher, NOW);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe('https://sandbox-api.polar.sh/v1/customer-portal/license-keys/validate');
    expect(asked[0].body).toEqual({ key: 'CHIRP-1234', organization_id: 'org-1', benefit_id: 'benefit-1' });
    expect(Object.keys(asked[0].headers).sort()).toEqual(['Accept', 'Content-Type']);
  });

  it('takes a granted key and keeps only what the page needs', async () => {
    const { fetcher } = polar(200, granted);
    const answer = await askAbout('CHIRP-1234', SHOP, fetcher, NOW);
    expect(answer).toEqual({ state: 'good', licence: { key: 'CHIRP-1234', shown: '****-7F2A', expiresAt: null, checkedAt: NOW } });
    // The buyer's email came back from Polar; it is not kept.
    expect(JSON.stringify(answer)).not.toContain('someone@example.com');
  });

  it('leaves the product out when none is set', async () => {
    const { asked, fetcher } = polar(200, granted);
    await askAbout('CHIRP-1234', { api: 'https://api.polar.sh', organizationId: 'org-1' }, fetcher, NOW);
    expect(asked[0].url).toBe('https://api.polar.sh/v1/customer-portal/license-keys/validate');
    expect(asked[0].body).toEqual({ key: 'CHIRP-1234', organization_id: 'org-1' });
  });

  it('says no to an unknown, ended or run-out key', async () => {
    expect(await askAbout('NOPE', SHOP, polar(404, { error: 'ResourceNotFound' }).fetcher, NOW)).toEqual({ state: 'bad' });
    expect(await askAbout('not a key', SHOP, polar(422, { detail: [] }).fetcher, NOW)).toEqual({ state: 'bad' });
    expect(await askAbout('K', SHOP, polar(200, { ...granted, status: 'revoked' }).fetcher, NOW)).toEqual({ state: 'bad' });
    expect(await askAbout('K', SHOP, polar(200, { ...granted, expires_at: '2027-01-01T00:00:00Z' }).fetcher, NOW)).toEqual({ state: 'bad' });
  });

  it('says no to a key that belongs to another product', async () => {
    expect(await askAbout('K', SHOP, polar(200, { ...granted, benefit_id: 'benefit-2' }).fetcher, NOW)).toEqual({ state: 'bad' });
  });

  it('does not ask at all for an empty key', async () => {
    const { asked, fetcher } = polar(200, granted);
    expect(await askAbout('   ', SHOP, fetcher, NOW)).toEqual({ state: 'bad' });
    expect(asked).toHaveLength(0);
  });

  it('knows nothing when there is no answer', async () => {
    const down = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await askAbout('K', SHOP, down, NOW)).toEqual({ state: 'unreachable' });
    expect(await askAbout('K', SHOP, polar(500).fetcher, NOW)).toEqual({ state: 'unreachable' });
    expect(await askAbout('K', SHOP, polar(429).fetcher, NOW)).toEqual({ state: 'unreachable' });
    expect(await askAbout('K', SHOP, polar(200, 'not an object').fetcher, NOW)).toEqual({ state: 'unreachable' });
  });

  it('keeps a date the key runs out on, and hides the key itself when Polar sends no short form', async () => {
    const { fetcher } = polar(200, { status: 'granted', benefit_id: 'benefit-1', expires_at: '2027-06-01T00:00:00Z' });
    const answer = await askAbout('CHIRP-ABCD-9Z8Y', SHOP, fetcher, NOW);
    expect(answer).toEqual({ state: 'good', licence: { key: 'CHIRP-ABCD-9Z8Y', shown: '····9Z8Y', expiresAt: '2027-06-01T00:00:00Z', checkedAt: NOW } });
  });
});

describe('a stored key', () => {
  const licence: Licence = { key: 'CHIRP-1234', shown: '····1234', expiresAt: null, checkedAt: NOW };

  it('unlocks the paid plan, also without a connection, for a while', () => {
    expect(unlocked(licence, NOW)).toBe(true);
    expect(unlocked(licence, NOW + GOOD_WITHOUT_ASKING - 1)).toBe(true);
    expect(unlocked(licence, NOW + GOOD_WITHOUT_ASKING)).toBe(false);
    expect(unlocked(null, NOW)).toBe(false);
  });

  it('stops on the day it runs out', () => {
    const ends = { ...licence, expiresAt: '2027-01-12T00:00:00Z' };
    expect(unlocked(ends, NOW)).toBe(true);
    expect(unlocked(ends, Date.parse('2027-01-12T00:00:00Z'))).toBe(false);
  });

  it('is not trusted when its yes comes from the future', () => {
    expect(unlocked({ ...licence, checkedAt: NOW + 3 * DAY }, NOW)).toBe(false);
    expect(dueForAsking({ ...licence, checkedAt: NOW + 3 * DAY }, NOW)).toBe(true);
  });

  it('is asked about again after a day', () => {
    expect(dueForAsking(licence, NOW + RECHECK_AFTER - 1)).toBe(false);
    expect(dueForAsking(licence, NOW + RECHECK_AFTER)).toBe(true);
    expect(dueForAsking(null, NOW)).toBe(false);
  });

  it('comes back from storage as it went in', () => {
    const ends = { ...licence, expiresAt: '2027-06-01T00:00:00Z' };
    expect(unpackLicence(packLicence(ends))).toEqual(ends);
  });

  it('counts as nothing when storage holds rubbish', () => {
    expect(unpackLicence(null)).toBeNull();
    expect(unpackLicence('')).toBeNull();
    expect(unpackLicence('{')).toBeNull();
    expect(unpackLicence('[]')).toBeNull();
    expect(unpackLicence(JSON.stringify({ key: '', checkedAt: NOW }))).toBeNull();
    expect(unpackLicence(JSON.stringify({ key: 'has space', checkedAt: NOW }))).toBeNull();
    expect(unpackLicence(JSON.stringify({ key: 'K', checkedAt: 'yesterday' }))).toBeNull();
    expect(unpackLicence(JSON.stringify({ key: 'x'.repeat(500), checkedAt: NOW }))).toBeNull();
    // A date that is not a date is dropped, the rest is kept.
    expect(unpackLicence(JSON.stringify({ key: 'CHIRP-1234', checkedAt: NOW, expiresAt: 'soon', shown: 7 }))).toEqual({ key: 'CHIRP-1234', shown: '····1234', expiresAt: null, checkedAt: NOW });
  });

  it('tidies what was pasted and hides what is shown', () => {
    expect(tidyKey(' AB CD\n-12 ')).toBe('ABCD-12');
    expect(shownKey('CHIRP-ABCD-9Z8Y')).toBe('····9Z8Y');
    expect(shownKey('abc')).toBe('abc');
  });
});
