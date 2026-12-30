import { describe, expect, it } from 'vitest';
import { envelope } from '../src/audio/pcm';
import { TEMPLATES, templateById, type Assets, type Ctx } from '../src/render';
import { buildScene, type Format } from '../src/render/scene';
import { toLines } from '../src/transcript/lines';
import { spreadWords } from '../src/transcript/words';
import type { Line, Speaker } from '../src/types';

/**
 * A stand-in for a canvas that draws nothing and writes down every piece of text it is asked to draw.
 * Every letter is half as wide as the font is tall, which is close enough to test what is written and where.
 */
function recorder() {
  const written: { text: string; x: number; y: number }[] = [];
  const drawn: unknown[] = [];
  const state: Record<string, unknown> = { font: '10px sans-serif', fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, textAlign: 'left' };
  const size = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 10);
  const ctx = new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'measureText') return (text: string) => ({ width: text.length * size() * 0.5 });
      if (key === 'fillText') return (text: string, x: number, y: number) => void written.push({ text, x, y });
      if (key === 'drawImage') return (image: unknown) => void drawn.push(image);
      if (key.startsWith('create')) return () => ({ addColorStop() {} });
      return () => {};
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as Ctx;
  return { ctx, written, drawn };
}

function talk(...turns: [Speaker, string, number, number][]): Line[] {
  return toLines(turns.flatMap(([speaker, text, start, end]) => spreadWords(text, start, end, speaker)));
}

const NOTHING: Assets = { agent: null, mark: null, logo: null };

function sceneFor(format: Format, extra: { headline?: string; cta?: string } = {}) {
  const lines = talk(['agent', 'Thank you for calling the dentist.', 0.5, 2.5], ['caller', 'Hello my name is Daniel Brooks.', 3, 5], ['agent', 'Lovely to meet you.', 5.5, 6.5]);
  for (const word of lines[1].words) if (/Daniel|Brooks/.test(word.text)) word.bleep = true;
  const sound = new Float32Array(16000 * 7);
  for (let i = 0; i < sound.length; i++) sound[i] = Math.sin(i / 5) * 0.4;
  return buildScene({ lines, levels: { agent: envelope(sound, 16000), caller: envelope(sound, 16000) }, jumps: [], duration: 7 }, { format, brand: { name: 'Bright Smile', agentName: 'Ava', ...extra } });
}

/** Everything written at one moment, as one string. */
function writtenAt(format: Format, time: number, extra = {}): string {
  const { ctx, written } = recorder();
  templateById('stage').draw(ctx, sceneFor(format, extra), time, NOTHING);
  return written.map((w) => w.text).join(' ');
}

describe('the Stage look', () => {
  it('is one of the looks on offer', () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual(['night', 'paper', 'stage', 'dusk', 'sand']);
    expect(templateById('stage').name).toBe('Stage');
  });

  it('draws every moment of every size, with and without a headline and a last screen', () => {
    for (const format of ['vertical', 'square', 'wide'] as Format[]) {
      for (const extra of [{}, { headline: 'Booked in forty seconds', cta: 'brightsmile.example' }]) {
        const scene = sceneFor(format, extra);
        for (let time = 0; time <= scene.duration; time += 0.25) {
          const { ctx, written } = recorder();
          expect(() => templateById('stage').draw(ctx, scene, time, NOTHING)).not.toThrow();
          // Whatever is written starts inside the picture.
          for (const w of written) {
            expect(w.x).toBeGreaterThanOrEqual(0);
            expect(w.x).toBeLessThanOrEqual(scene.width);
            expect(w.y).toBeGreaterThanOrEqual(0);
            expect(w.y).toBeLessThanOrEqual(scene.height);
          }
        }
      }
    }
  });

  it('shows the line that is being said, and only that one', () => {
    const first = writtenAt('vertical', 1.5);
    expect(first).toContain('calling');
    expect(first).not.toContain('Lovely');
    const last = writtenAt('vertical', 6);
    expect(last).toContain('Lovely');
    expect(last).not.toContain('calling');
  });

  it('never writes a hidden word, in any size, at any moment', () => {
    for (const format of ['vertical', 'square', 'wide'] as Format[]) {
      const scene = sceneFor(format);
      let said = '';
      for (let time = 0; time <= scene.duration; time += 0.1) said += ` ${writtenAt(format, time)}`;
      expect(said).toContain('Hello');
      expect(said).not.toMatch(/Daniel|Brooks/);
    }
  });

  it('gives the caller a mascot only when one was chosen, in every look', () => {
    const pictures = (name: string) => ({ frames: [0, 1].map((eyes) => [0, 1, 2, 3].map((mouth) => `${name}-${eyes}-${mouth}` as unknown as CanvasImageSource)), aspect: 1 });
    for (const look of TEMPLATES) {
      const plain = recorder();
      look.draw(plain.ctx, sceneFor('vertical'), 4, { agent: pictures('agent'), mark: null, logo: null });
      expect(plain.drawn.some((image) => String(image).startsWith('caller'))).toBe(false);
      const both = recorder();
      look.draw(both.ctx, sceneFor('vertical'), 4, { agent: pictures('agent'), mark: null, logo: null, caller: pictures('caller') });
      expect(both.drawn.some((image) => String(image).startsWith('agent'))).toBe(true);
      expect(both.drawn.some((image) => String(image).startsWith('caller'))).toBe(true);
    }
  });

  it('shows the headline and, at the end, what to do next', () => {
    const extra = { headline: 'Booked in forty seconds', cta: 'brightsmile.example' };
    expect(writtenAt('vertical', 1.5, extra)).toContain('Booked');
    const scene = sceneFor('vertical', extra);
    expect(scene.outro).toBeGreaterThan(0);
    expect(writtenAt('vertical', scene.duration - 0.1, extra)).toContain('brightsmile.example');
  });
});
