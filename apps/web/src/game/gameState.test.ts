import { describe, expect, it } from 'vitest';
import { gameReducer, initialGameState } from './gameState.js';

const played = (...moves: string[]) =>
  moves.reduce((s, uci) => gameReducer(s, { type: 'move', uci }), initialGameState());

describe('gameReducer', () => {
  it('appends moves and follows the latest one', () => {
    const state = gameReducer(played('e2e4'), { type: 'view', ply: 0 });
    expect(gameReducer(state, { type: 'move', uci: 'e7e5' })).toMatchObject({
      moves: ['e2e4', 'e7e5'],
      viewPly: null,
    });
  });

  it('takes back the last move', () => {
    expect(gameReducer(played('e2e4', 'e7e5'), { type: 'takeback' }).moves).toEqual(['e2e4']);
  });

  it('clamps navigation and returns to live at the last ply', () => {
    const state = played('e2e4', 'e7e5');
    expect(gameReducer(state, { type: 'view', ply: -3 }).viewPly).toBe(0);
    expect(gameReducer(state, { type: 'view', ply: 1 }).viewPly).toBe(1);
    expect(gameReducer(state, { type: 'view', ply: 9 }).viewPly).toBeNull();
  });

  it('resets to the start position', () => {
    expect(gameReducer(played('e2e4'), { type: 'reset' })).toEqual(initialGameState());
  });
});
