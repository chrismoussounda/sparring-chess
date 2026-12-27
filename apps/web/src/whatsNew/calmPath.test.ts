import { describe, expect, it } from 'vitest';
import { isCalmPath } from './calmPath.js';

describe('isCalmPath', () => {
  it('takes the home, progress, games and account pages', () => {
    for (const path of ['/', '/account', '/u/ann', '/u/ann/progress'])
      expect(isCalmPath(path)).toBe(true);
  });

  it('leaves games, boards and exercises alone', () => {
    for (const path of [
      '/play',
      '/board',
      '/games/1',
      '/puzzles',
      '/camp',
      '/start',
      '/learn/pins',
      '/openings/drill',
      '/u/ann/weaknesses/opening',
      '/account/reset',
    ])
      expect(isCalmPath(path)).toBe(false);
  });
});
