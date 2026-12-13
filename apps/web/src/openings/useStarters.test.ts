import { describe, expect, it } from 'vitest';
import { beginnerStarters } from './useStarters.js';

describe('beginner starters', () => {
  it('gives one White opening and two Black answers', () => {
    expect(beginnerStarters('white').map((s) => s.id)).toEqual(['italian']);
    expect(beginnerStarters('black').map((s) => s.id)).toEqual([
      'open-game',
      'queens-gambit-declined',
    ]);
  });
});
