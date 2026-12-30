import { describe, expect, it } from 'vitest';
import { findPrivate } from '../site/lib/agent-tools';

describe('the transcript check for assistants', () => {
  it('hides the private words and leaves the rest', () => {
    const { text, hidden } = findPrivate('Agent: Thanks for calling. May I have your name?\nCaller: My name is Daniel Reed, and my number is 415-555-0142.');
    expect(text).toContain('Thanks for calling.');
    expect(text).not.toMatch(/Daniel|Reed|0142/);
    expect(text.split('\n').length).toBe(2);
    expect(new Set(hidden.map((h) => h.reason))).toEqual(new Set(['name', 'number']));
  });

  it('takes nothing without complaint', () => {
    expect(findPrivate('')).toEqual({ text: '', hidden: [] });
  });
});
