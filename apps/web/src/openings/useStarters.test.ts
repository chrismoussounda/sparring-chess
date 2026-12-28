import { describe, expect, it, vi } from 'vitest';
import { beginnerStarters, useStarterDrill } from './useStarters.js';

vi.mock('../players/usePlayer.js', () => ({ useIsNewPlayer: () => true }));

describe('beginner starters', () => {
  it('gives one White opening and two Black answers', () => {
    expect(beginnerStarters('white').map((s) => s.id)).toEqual(['italian']);
    expect(beginnerStarters('black').map((s) => s.id)).toEqual([
      'open-game',
      'queens-gambit-declined',
    ]);
  });
});

describe('starter drill of a new player', () => {
  it('shows the starter ideas in the repertoire drill only', () => {
    expect(useStarterDrill('black', false).ideas).toHaveLength(2);
    expect(useStarterDrill('black', true).ideas).toEqual([]);
  });
});
