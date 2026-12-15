import { describe, expect, it } from 'vitest';
import { formatSpan } from './eta.js';

describe('formatSpan', () => {
  it('says seconds and minutes below an hour', () => {
    expect(formatSpan(25, 'en')).toBe('25 sec');
    expect(formatSpan(0.4, 'en')).toBe('1 sec');
    expect(formatSpan(150, 'en')).toBe('3 min');
  });

  it('rounds to five minutes past an hour', () => {
    expect(formatSpan(6000, 'en')).toBe('1 hr 40 min');
    expect(formatSpan(7190, 'en')).toBe('2 hr');
  });

  it('writes the units in French', () => {
    expect(formatSpan(6000, 'fr').replace(/\s/g, ' ')).toBe('1 h 40 min');
    expect(formatSpan(25, 'fr').replace(/\s/g, ' ')).toBe('25 s');
  });
});
