import { describe, expect, it } from 'vitest';
import {
  judgeCampMove,
  CAMP_PRINCIPLE_TEXTS,
  CAMP_PRINCIPLES,
  STRUCTURE_TEXTS,
  STRUCTURES,
} from './camp.js';

describe('judgeCampMove', () => {
  it('accepts a sound move the engine does not prefer', () => {
    expect(judgeCampMove({ principles: ['develops'], drop: 4, rating: 1200 })).toBe('logical');
    expect(judgeCampMove({ principles: ['develops'], drop: 4, rating: 1800 })).toBe('inaccurate');
  });

  it('calls a cheap move that breaks a principle loose', () => {
    expect(judgeCampMove({ principles: ['early-queen'], drop: 1, rating: 1500 })).toBe('loose');
  });

  it('calls a big drop a mistake whatever the principles', () => {
    expect(judgeCampMove({ principles: ['castles'], drop: 12, rating: 1500 })).toBe('mistake');
  });
});

describe('camp texts', () => {
  it('has every structure and principle in both languages', () => {
    for (const id of STRUCTURES) {
      for (const lang of ['en', 'fr'] as const) {
        const text = STRUCTURE_TEXTS[id][lang];
        expect(text.name && text.owner && text.other).toBeTruthy();
      }
    }
    for (const p of CAMP_PRINCIPLES)
      expect(CAMP_PRINCIPLE_TEXTS[p].en && CAMP_PRINCIPLE_TEXTS[p].fr).toBeTruthy();
  });
});
