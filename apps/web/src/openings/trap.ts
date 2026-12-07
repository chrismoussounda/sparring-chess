import { sameMove, trapMoves, type OpeningTrap, type RepertoireColor } from '@sparring/shared';
import { Chess } from 'chess.js';
import { walkLine } from './tree.js';

export type TrapSide = 'set' | 'avoid';
export type TrapOutcome = 'playing' | 'fell' | 'avoided' | 'done';

export interface TrapState {
  ply: number;
  outcome: TrapOutcome;
}

export const START: TrapState = { ply: 0, outcome: 'playing' };

export function trapLine(trap: OpeningTrap) {
  const moves = trapMoves(trap);
  const chess = new Chess();
  for (const uci of moves.slice(0, trap.errorPly)) chess.move(uci);
  const safe = chess.move(trap.safe);
  return { moves, safe: safe.from + safe.to + (safe.promotion ?? '') };
}

export const playerColor = (trap: OpeningTrap, side: TrapSide): RepertoireColor =>
  side === 'set' ? trap.setter : trap.setter === 'white' ? 'black' : 'white';

export const isPlayerPly = (trap: OpeningTrap, side: TrapSide, ply: number) =>
  (ply % 2 === 0) === (playerColor(trap, side) === 'white');

/** The avoiding side must find the safe move alone at the error ply; elsewhere the line is shown. */
export const isCritical = (trap: OpeningTrap, side: TrapSide, state: TrapState) =>
  side === 'avoid' && state.outcome === 'playing' && state.ply === trap.errorPly;

export function advance(trap: OpeningTrap, moves: readonly string[], state: TrapState): TrapState {
  const ply = state.ply + 1;
  if (ply < moves.length) return { ...state, ply };
  return { ply, outcome: state.outcome === 'fell' ? 'fell' : 'done' };
}

/** A player move: null when it is refused and the board goes back. */
export function playerMove(
  trap: OpeningTrap,
  side: TrapSide,
  line: { moves: readonly string[]; safe: string },
  state: TrapState,
  uci: string,
): TrapState | null {
  const same = (played: string, expected: string) =>
    sameMove(expected, played.slice(0, 2), played.slice(2, 4), played[4]);
  if (isCritical(trap, side, state)) {
    if (same(uci, line.safe)) return { ply: state.ply, outcome: 'avoided' };
    if (same(uci, line.moves[state.ply]!))
      return advance(trap, line.moves, { ...state, outcome: 'fell' });
    return null;
  }
  return same(uci, line.moves[state.ply] ?? '') ? advance(trap, line.moves, state) : null;
}

/** "Try another move" starts where the trap is decided; this colour plays, the engine answers. */
export const triedColor = (trap: OpeningTrap): RepertoireColor =>
  trap.errorPly % 2 === 0 ? 'white' : 'black';

export function sanAt(moves: readonly string[], ply: number) {
  const { chess } = walkLine(moves.slice(0, ply));
  const uci = moves[ply];
  return uci
    ? chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    : '';
}
