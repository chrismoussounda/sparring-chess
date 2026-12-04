import { describe, expect, it } from 'vitest';
import { animationSpeed, coordinates } from './boardOptions.js';

describe('board options', () => {
  it('keeps known values and falls back to the defaults', () => {
    expect(coordinates('outside')).toBe('outside');
    expect(coordinates('everywhere')).toBe('inside');
    expect(animationSpeed('slow')).toBe('slow');
    expect(animationSpeed('toString')).toBe('normal');
  });
});
