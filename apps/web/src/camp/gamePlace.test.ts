import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CampPlace } from './game.js';
import { dropGamePlace, gamePlace, keepGamePlace } from './gamePlace.js';

const start = ['e2e4', 'e7e5'];

describe('gamePlace', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      removeItem: (key: string) => kept.delete(key),
    });
  });

  const fresh = { moves: start, judged: [] };
  const later = (...more: string[]): CampPlace => ({
    moves: [...start, ...more],
    judged: [{ verdict: 'logical', principles: ['develops'] }],
  });

  it('goes on with the game left in progress, its judged moves included', () => {
    keepGamePlace('ana', 'italian-black', 'play', later('g1f3', 'b8c6'));
    expect(gamePlace('ana', 'italian-black', 'play', start)).toEqual(later('g1f3', 'b8c6'));
    expect(gamePlace('ana', 'italian-black', 'finish', start)).toEqual(fresh);
    expect(gamePlace('bob', 'italian-black', 'play', start)).toEqual(fresh);
  });

  it('starts afresh for another position or once the game is dropped', () => {
    keepGamePlace('ana', 'italian-black', 'finish', { ...fresh, moves: ['d2d4', 'd7d5', 'c2c4'] });
    expect(gamePlace('ana', 'italian-black', 'finish', start)).toEqual(fresh);
    keepGamePlace('ana', 'italian-black', 'finish', later('g1f3'));
    dropGamePlace('ana', 'italian-black', 'finish');
    expect(gamePlace('ana', 'italian-black', 'finish', start)).toEqual(fresh);
  });

  it('starts afresh when what was kept cannot be read', () => {
    localStorage.setItem('sparring.campGame.ana.italian-black.play', 'e2e4 e7e5 g1f3');
    expect(gamePlace('ana', 'italian-black', 'play', start)).toEqual(fresh);
  });
});
