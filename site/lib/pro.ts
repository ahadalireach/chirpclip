import { useCallback, useEffect, useState } from 'react';
import { askAbout, dueForAsking, LICENCE_KEY, packLicence, unlocked, unpackLicence, type Answer, type Licence, type Shop } from '../../src/app/licence';

/*
 * The paid plan on the site. It is switched on by three values in `site/.env` (all public ids, no secrets):
 * the Polar organisation, the benefit that stands for this product, and the link to the checkout.
 * Until the organisation is set there is no paid plan at all: nothing about it shows, and no request is made.
 */

const env = import.meta.env;
const organizationId = String(env.VITE_POLAR_ORG_ID ?? '').trim();

export interface ProShop extends Shop {
  /** Where a key is bought, or '' when no link is set. */
  checkout: string;
}

export const SHOP: ProShop | null = organizationId
  ? {
      organizationId,
      benefitId: String(env.VITE_POLAR_BENEFIT_ID ?? '').trim() || undefined,
      api: String(env.VITE_POLAR_API ?? '').trim() || 'https://api.polar.sh',
      checkout: String(env.VITE_POLAR_CHECKOUT_URL ?? '').trim(),
    }
  : null;

function read(): Licence | null {
  try {
    return unpackLicence(localStorage.getItem(LICENCE_KEY));
  } catch {
    return null;
  }
}

function write(licence: Licence | null): void {
  try {
    if (licence) localStorage.setItem(LICENCE_KEY, packLicence(licence));
    else localStorage.removeItem(LICENCE_KEY);
  } catch {
    // Storage is full or switched off: the key works for this visit and is asked for again next time.
  }
}

/** One question per visit about the stored key, however often the page asks for it. */
let asking: Promise<Answer> | null = null;

export interface Pro {
  /** False when the site has no paid plan set up. */
  offered: boolean;
  /** Whether the paid plan is unlocked right now. */
  on: boolean;
  licence: Licence | null;
  checkout: string;
  /** Asks Polar about a key and keeps it if it is good. */
  unlock(key: string): Promise<Answer['state']>;
  /** Takes the key out of this browser. */
  forget(): void;
}

export function usePro(): Pro {
  const [licence, setLicence] = useState<Licence | null>(() => (SHOP ? read() : null));

  // A stored key is asked about again once a day. A clear no ends it; no answer leaves it as it is.
  useEffect(() => {
    if (!SHOP || !licence || !dueForAsking(licence)) return;
    let alive = true;
    asking ??= askAbout(licence.key, SHOP);
    void asking.then((answer) => {
      if (!alive || answer.state === 'unreachable') return;
      const next = answer.state === 'good' ? answer.licence : null;
      write(next);
      setLicence(next);
    });
    return () => {
      alive = false;
    };
    // Only on arrival: a key that was just checked is not due.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unlock = useCallback(async (key: string): Promise<Answer['state']> => {
    if (!SHOP) return 'bad';
    const answer = await askAbout(key, SHOP);
    if (answer.state === 'good') {
      write(answer.licence);
      setLicence(answer.licence);
    }
    return answer.state;
  }, []);

  const forget = useCallback(() => {
    write(null);
    setLicence(null);
  }, []);

  return { offered: SHOP !== null, on: SHOP !== null && unlocked(licence), licence, checkout: SHOP?.checkout ?? '', unlock, forget };
}
