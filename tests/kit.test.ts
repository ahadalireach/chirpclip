import { describe, expect, it } from 'vitest';
import { LARGEST_LOGO, packKit, unpackKit } from '../src/app/kit';
import { DEFAULT_SETTINGS } from '../src/app/project';
import { DEFAULT_BRAND } from '../src/render/scene';

const LOOKS = ['night', 'paper', 'stage'];
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

describe('the brand kit', () => {
  it('comes back as it was saved', () => {
    const settings = { ...DEFAULT_SETTINGS, template: 'paper', format: 'square' as const, pauses: 'tight' as const, callerFace: 'mascot' as const, range: { start: 3, end: 9 }, brand: { ...DEFAULT_BRAND, name: 'Bright Smile Dental', accent: '#2a7de1', cta: 'brightsmile.example' } };
    const kit = unpackKit(packKit({ ...settings, cover: 'silence' }, 1, LOGO, { agent: LOGO }), LOOKS);
    expect(kit).toEqual({ brand: settings.brand, template: 'paper', format: 'square', pauses: 'tight', callerFace: 'mascot', cover: 'silence', model: 1, logo: LOGO, agentPicture: LOGO, callerPicture: null });
    // The chosen part belongs to one recording, not to the kit.
    expect('range' in kit).toBe(false);
  });

  it('gives nothing for nothing or for rubbish', () => {
    expect(unpackKit(null, LOOKS)).toEqual({});
    expect(unpackKit('', LOOKS)).toEqual({});
    expect(unpackKit('{not json', LOOKS)).toEqual({});
    expect(unpackKit('"text"', LOOKS)).toEqual({});
    expect(unpackKit('null', LOOKS)).toEqual({});
  });

  it('keeps the sound parts and drops the rest', () => {
    const kit = unpackKit(
      JSON.stringify({
        brand: { name: 'x'.repeat(500), accent: 'javascript:alert(1)', tagline: 42, agentName: 'Ava', extra: 'no' },
        template: 'a look that is gone',
        format: 'huge',
        pauses: 'none',
        callerFace: 'a photo',
        model: 99,
        logo: 'https://example.com/logo.png',
      }),
      LOOKS,
    );
    expect(kit.brand!.name.length).toBe(120);
    expect(kit.brand!.accent).toBe(DEFAULT_BRAND.accent);
    expect(kit.brand!.tagline).toBe(DEFAULT_BRAND.tagline);
    expect(kit.brand!.agentName).toBe('Ava');
    expect('extra' in kit.brand!).toBe(false);
    expect(kit.template).toBeUndefined();
    expect(kit.format).toBeUndefined();
    expect(kit.pauses).toBeUndefined();
    expect(kit.model).toBeUndefined();
    expect(kit.logo).toBeUndefined();
  });

  it('does not keep a logo that is too big', () => {
    const big = 'data:image/png;base64,' + 'A'.repeat(LARGEST_LOGO);
    expect(unpackKit(packKit(DEFAULT_SETTINGS, 0, big), LOOKS).logo).toBeNull();
    expect(unpackKit(JSON.stringify({ logo: big }), LOOKS).logo).toBeUndefined();
  });
});
