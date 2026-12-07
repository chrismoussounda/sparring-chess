import { OPENING_TRAPS } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  advance,
  isPlayerPly,
  playerMove,
  START,
  trapLine,
  triedColor,
  type TrapState,
  sanAt,
} from './trap.js';

const elephant = OPENING_TRAPS.find((trap) => trap.id === 'elephant')!;
const line = trapLine(elephant);

describe('trap trainer', () => {
  it('finds the safe move as UCI', () => {
    expect(line.safe).toBe('e2e3');
    expect(line.moves[elephant.errorPly]).toBe('c3d5');
  });

  it('lets the setter play the line to the end', () => {
    expect(isPlayerPly(elephant, 'set', 1)).toBe(true);
    expect(isPlayerPly(elephant, 'set', 0)).toBe(false);
    let state: TrapState = { ply: line.moves.length - 1, outcome: 'playing' };
    expect(playerMove(elephant, 'set', line, state, 'a1a2')).toBeNull();
    expect(playerMove(elephant, 'set', line, state, line.moves.at(-1)!)).toEqual({
      ply: line.moves.length,
      outcome: 'done',
    });
    state = START;
    expect(advance(elephant, line.moves, state).ply).toBe(1);
  });

  it('asks the other side for the safe move at the error', () => {
    const state = { ply: elephant.errorPly, outcome: 'playing' as const };
    expect(playerMove(elephant, 'avoid', line, state, 'e2e3')?.outcome).toBe('avoided');
    expect(playerMove(elephant, 'avoid', line, state, 'c3d5')).toEqual({
      ply: elephant.errorPly + 1,
      outcome: 'fell',
    });
    expect(playerMove(elephant, 'avoid', line, state, 'a2a3')).toBeNull();
  });

  it('lets the victim try another move where the trap is decided', () => {
    expect(triedColor(elephant)).toBe('white');
    const blackburne = OPENING_TRAPS.find((trap) => trap.id === 'blackburne-shilling')!;
    expect(triedColor(blackburne)).toBe('white');
  });
});

describe('sanAt', () => {
  it('gives the SAN of the move at a ply', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3'];
    expect(sanAt(moves, 0)).toBe('e4');
    expect(sanAt(moves, 2)).toBe('Nf3');
    expect(sanAt(moves, 3)).toBe('');
  });
});
