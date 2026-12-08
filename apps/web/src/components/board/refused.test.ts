import { describe, expect, it } from 'vitest';
import { refusedMove } from './refused.js';

const dests = new Map([
  ['g1', ['f3', 'h3']],
  ['e2', ['e3', 'e4']],
]);
const white = new Set(['g1', 'e2', 'd1']);
const movableAt = (square: string) => white.has(square);

describe('refusedMove', () => {
  it('takes a drag onto a square the piece cannot reach', () => {
    expect(refusedMove({ down: 'g1', selected: null, up: 'g3' }, dests, movableAt)).toEqual([
      'g1',
      'g3',
    ]);
    expect(refusedMove({ down: 'd1', selected: 'g1', up: 'd4' }, dests, movableAt)).toEqual([
      'd1',
      'd4',
    ]);
  });

  it('takes a click on a square the selected piece cannot reach', () => {
    expect(refusedMove({ down: 'g4', selected: 'g1', up: 'g4' }, dests, movableAt)).toEqual([
      'g1',
      'g4',
    ]);
  });

  it('leaves out allowed moves, plain selections and drops off the board', () => {
    const none = [
      { down: 'g1', selected: null, up: 'f3' },
      { down: 'g1', selected: null, up: 'g1' },
      { down: 'g1', selected: null, up: null },
      { down: 'f3', selected: 'g1', up: 'f3' },
      { down: 'e2', selected: 'g1', up: 'e2' },
      { down: 'g4', selected: null, up: 'g4' },
      { down: 'g4', selected: 'g1', up: 'g5' },
      { down: 'a7', selected: 'a8', up: 'a7' },
    ];
    for (const squares of none) expect(refusedMove(squares, dests, movableAt)).toBeNull();
  });
});
