import { judgeMove, keepsResult, parseUci, type PuzzleMove } from '@sparring/shared';
import { Chess } from 'chess.js';

export interface PuzzleState {
  fen: string;
  index: number;
  outcome: 'playing' | 'checking' | 'solved' | 'failed';
  lastMove?: readonly [string, string];
  wrong?: string;
  /** The engine's move, and where it was due, when another move that keeps the result solved the puzzle. */
  preferred?: { uci: string; fen: string };
  /** The position before a move the stored lines could not judge, to go back to if it fails. */
  before?: { fen: string; lastMove?: readonly [string, string]; uci: string };
}

export interface PuzzleLines {
  line: readonly string[];
  steps: readonly (readonly PuzzleMove[])[];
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

const stepOf = (puzzle: PuzzleLines, index: number) => puzzle.steps[index / 2] ?? [];

// Like Lichess puzzles, any mate counts, even when the engine line mates another way; like its
// "Learn from your mistakes", so does any move that keeps the result.
export function playerMove(state: PuzzleState, puzzle: PuzzleLines, uci: string): PuzzleState {
  const moved = play(state.fen, uci);
  const expected = puzzle.line[state.index]!;
  if (uci === expected || moved.mate) {
    const index = state.index + 1;
    return {
      fen: moved.fen,
      lastMove: moved.lastMove,
      index,
      outcome: index >= puzzle.line.length || moved.mate ? 'solved' : 'playing',
    };
  }
  const verdict = judgeMove(stepOf(puzzle, state.index), uci, new Chess(state.fen).moves().length);
  if (verdict === 'good' || verdict === 'best') {
    return {
      ...state,
      fen: moved.fen,
      lastMove: moved.lastMove,
      outcome: 'solved',
      preferred: { uci: expected, fen: state.fen },
    };
  }
  if (verdict === 'unknown' && stepOf(puzzle, state.index).length > 0) {
    return {
      ...state,
      fen: moved.fen,
      lastMove: moved.lastMove,
      outcome: 'checking',
      before: { fen: state.fen, lastMove: state.lastMove, uci },
    };
  }
  return { ...state, outcome: 'failed', wrong: uci };
}

/** Settles a `checking` move from the player's win chances with the best move and with theirs. */
export function checkedMove(
  state: PuzzleState,
  puzzle: PuzzleLines,
  best: number,
  played: number,
): PuzzleState {
  const { before } = state;
  if (state.outcome !== 'checking' || !before) return state;
  if (keepsResult(best, played)) {
    const preferred = { uci: puzzle.line[state.index]!, fen: before.fen };
    return { ...state, outcome: 'solved', preferred, before: undefined };
  }
  return {
    fen: before.fen,
    lastMove: before.lastMove,
    index: state.index,
    outcome: 'failed',
    wrong: before.uci,
  };
}

export function replyMove(state: PuzzleState, line: readonly string[]): PuzzleState {
  const moved = play(state.fen, line[state.index]!);
  return { ...state, fen: moved.fen, lastMove: moved.lastMove, index: state.index + 1 };
}
