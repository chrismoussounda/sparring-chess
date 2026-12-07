import type { GameSnapshot } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { opponentPgnName } from './pgnName.js';

const game = (over: Partial<GameSnapshot>) =>
  ({ personality: 'human', rating: 1200, ...over }) as GameSnapshot;

describe('opponentPgnName', () => {
  it('names the engine behind the opponent', () => {
    expect(opponentPgnName(game({}))).toBe('Maia 1200');
    expect(opponentPgnName(game({ personality: 'limited' }))).toBe('Stockfish 1200');
    expect(opponentPgnName(game({ personality: 'full' }))).toBe('Stockfish');
  });

  it('names the imitated player', () => {
    const imitate = { displayName: 'Bob' } as GameSnapshot['imitate'];
    expect(opponentPgnName(game({ imitate }))).toBe('Bob (Maia 1200)');
  });
});
