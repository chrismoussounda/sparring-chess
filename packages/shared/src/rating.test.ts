import { describe, expect, it } from 'vitest';
import { toChesscomRapid, toLichess } from './rating.js';

describe('toLichess', () => {
  it('reads the table at its rows', () => {
    expect(toLichess(1000, 'blitz')).toBe(1425);
    expect(toLichess(920, 'bullet')).toBe(1375);
    expect(toLichess(1255, 'rapid')).toBe(1615);
  });

  it('interpolates between rows', () => {
    expect(toLichess(1050, 'blitz')).toBe(1458);
    expect(toLichess(1000, 'rapid')).toBe(1429);
  });

  it('reads daily, classical and unknown as rapid', () => {
    for (const timeClass of ['daily', 'classical', null] as const) {
      expect(toLichess(1255, timeClass)).toBe(1615);
    }
  });

  it('extends past both ends of the table', () => {
    expect(toLichess(400, 'blitz')).toBe(1020);
    expect(toLichess(3100, 'blitz')).toBe(2815);
  });
});

describe('toChesscomRapid', () => {
  it('undoes toLichess for rapid', () => {
    for (const rating of [600, 1000, 1478, 1900, 2300]) {
      expect(Math.abs(toChesscomRapid(toLichess(rating, 'rapid')) - rating)).toBeLessThanOrEqual(1);
    }
  });
});
