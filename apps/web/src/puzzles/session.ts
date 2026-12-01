import { parseUci } from '@sparring/shared';
import { Chess } from 'chess.js';

export interface PuzzleState {
  fen: string;
  index: number;
  outcome: 'playing' | 'solved' | 'failed';
  lastMove?: readonly [string, string];
  wrong?: string;
}

export const startPuzzle = (fen: string): PuzzleState => ({ fen, index: 0, outcome: 'playing' });

function play(fen: string, uci: string) {
  const chess = new Chess(fen);
  const move = chess.move(parseUci(uci));
  return { fen: chess.fen(), lastMove: [move.from, move.to] as const, mate: chess.isCheckmate() };
}

/** The UCI of a board move, taking the expected promotion piece, or a queen. */
export function boardUci(fen: string, from: string, to: string, expected: string | undefined) {
  if (expected?.startsWith(from + to)) return expected;
  const promotes = new Chess(fen)
    .moves({ verbose: true })
    .some((m) => m.from === from && m.to === to && m.promotion);
  return from + to + (promotes ? 'q' : '');
}

export const playerTurn = (state: PuzzleState) =>
  state.outcome === 'playing' && state.index % 2 === 0;

// Like Lichess puzzles, any mate counts, even when the engine line mates another way.
export function playerMove(state: PuzzleState, line: readonly string[], uci: string): PuzzleState {
  const moved = play(state.fen, uci);
  if (uci !== line[state.index] && !moved.mate) return { ...state, outcome: 'failed', wrong: uci };
  const index = state.index + 1;
  return {
    fen: moved.fen,
    lastMove: moved.lastMove,
    index,
    outcome: index >= line.length || moved.mate ? 'solved' : 'playing',
  };
}

export function replyMove(state: PuzzleState, line: readonly string[]): PuzzleState {
  const moved = play(state.fen, line[state.index]!);
  return { ...state, fen: moved.fen, lastMove: moved.lastMove, index: state.index + 1 };
}
