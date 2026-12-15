import { judgeMove, keepsResult, parseUci, type PuzzleMove } from '@sparring/shared';
import { Chess, type Move, type Square } from 'chess.js';

export interface PuzzleState {
  fen: string;
  index: number;
  outcome: 'playing' | 'checking' | 'solved' | 'failed';
  lastMove?: readonly [string, string];
  wrong?: string;
  /** The engine's move, where it was due and the player's move, when another move that keeps the result solved the puzzle. */
  preferred?: Preferred;
  /** The position before a move the stored lines could not judge, to go back to if it fails. */
  before?: { fen: string; lastMove?: readonly [string, string]; uci: string };
  /** A move taken back because the engine could not check it. */
  unchecked?: string;
}

export interface Preferred {
  uci: string;
  fen: string;
  played: string;
  /** Win chances in percent after each move, when known. */
  wins?: { engine: number; played: number };
}

export interface PuzzleLines {
  line: readonly string[];
  steps: readonly (readonly PuzzleMove[])[];
}

/** The start of a puzzle, showing the opponent's move that led to it when there is one. */
export const startPuzzle = (fen: string, lastMove?: string): PuzzleState => ({
  fen,
  index: 0,
  outcome: 'playing',
  ...(lastMove && { lastMove: [lastMove.slice(0, 2), lastMove.slice(2, 4)] as const }),
});

function play(fen: string, uci: string) {
  const chess = new Chess(fen);
  const move = chess.move(parseUci(uci));
  return { fen: chess.fen(), lastMove: [move.from, move.to] as const, mate: chess.isCheckmate() };
}

/** A tap on a promotion square plays the expected piece (else a queen); a spoken one is kept. */
export function boardUci(
  fen: string,
  from: string,
  to: string,
  expected: string | undefined,
  promotion?: string,
) {
  const promotes = new Chess(fen)
    .moves({ verbose: true })
    .some((m) => m.from === from && m.to === to && m.promotion);
  if (!promotes) return from + to;
  if (promotion) return from + to + promotion;
  return expected?.startsWith(from + to) ? expected : `${from + to}q`;
}

export const playerTurn = (state: PuzzleState) =>
  state.outcome === 'playing' && state.index % 2 === 0;

const stepOf = (puzzle: PuzzleLines, index: number) => puzzle.steps[index / 2] ?? [];

// Like Lichess puzzles, any mate counts, even when the engine line mates another way; like its
// "Learn from your mistakes", so does any move that keeps the result.
export function playerMove(current: PuzzleState, puzzle: PuzzleLines, uci: string): PuzzleState {
  const state = { ...current, unchecked: undefined };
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
  const step = stepOf(puzzle, state.index);
  const verdict = judgeMove(step, uci, new Chess(state.fen).moves().length);
  if (verdict === 'good' || verdict === 'best') {
    const engine = step.find((m) => m.uci === expected) ?? step[0];
    const mine = step.find((m) => m.uci === uci);
    return {
      ...state,
      fen: moved.fen,
      lastMove: moved.lastMove,
      outcome: 'solved',
      preferred: {
        uci: expected,
        fen: state.fen,
        played: uci,
        ...(engine && mine && { wins: { engine: engine.win, played: mine.win } }),
      },
    };
  }
  if (verdict === 'unknown' && step.length > 0) {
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
    const preferred = {
      uci: puzzle.line[state.index]!,
      fen: before.fen,
      played: before.uci,
      wins: { engine: best, played },
    };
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

/** Takes back a `checking` move the engine could not check, so the player can try again. */
export function uncheckedMove(state: PuzzleState): PuzzleState {
  const { before } = state;
  if (state.outcome !== 'checking' || !before) return state;
  return {
    fen: before.fen,
    lastMove: before.lastMove,
    index: state.index,
    outcome: 'playing',
    unchecked: before.uci,
  };
}

export function replyMove(state: PuzzleState, line: readonly string[]): PuzzleState {
  const moved = play(state.fen, line[state.index]!);
  return { ...state, fen: moved.fen, lastMove: moved.lastMove, index: state.index + 1 };
}

export interface LineStep {
  fen: string;
  uci: string;
  lastMove: readonly [string, string];
}

/** The positions along `line` from `fen`, stopping at the first move that is not legal. */
export function walkLine(fen: string, line: readonly string[]): LineStep[] {
  const chess = new Chess(fen);
  const steps: LineStep[] = [];
  for (const uci of line) {
    try {
      const move = chess.move(parseUci(uci));
      steps.push({ fen: chess.fen(), uci, lastMove: [move.from, move.to] });
    } catch {
      break;
    }
  }
  return steps;
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const MAX_EXCHANGE = 8;

const attackerRank = (move: Move) => (move.piece === 'k' ? 100 : VALUES[move.piece]!);

/** The cheapest capture on `square` for the side to move, by static exchange, if it loses nothing. */
export function exchangeOn(chess: Chess, square: Square, depth = 0): { gain: number; move?: Move } {
  if (depth >= MAX_EXCHANGE) return { gain: 0 };
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured);
  const cheapest = captures.sort((a, b) => attackerRank(a) - attackerRank(b))[0];
  if (!cheapest) return { gain: 0 };
  chess.move(cheapest);
  const gain = VALUES[cheapest.captured!]! - exchangeOn(chess, square, depth + 1).gain;
  chess.undo();
  return gain >= 0 ? { gain, move: cheapest } : { gain: 0 };
}

/**
 * `line` with the captures that still pay on the square of its last capture, so its material is
 * counted once the exchange is over, as lichess-puzzler only ends a line when no capture is left.
 */
export function withExchange(fen: string, line: readonly string[]): string[] {
  const steps = walkLine(fen, line);
  const last = steps[steps.length - 1];
  if (!last) return [...line];
  const chess = new Chess(last.fen);
  const before = new Chess(steps.length > 1 ? steps[steps.length - 2]!.fen : fen);
  const square = last.lastMove[1] as Square;
  if (!before.get(square)) return steps.map((s) => s.uci);
  const extended = steps.map((s) => s.uci);
  for (let i = 0; i < MAX_EXCHANGE && !chess.isGameOver(); i++) {
    const { move } = exchangeOn(chess, square);
    if (!move) break;
    chess.move(move);
    extended.push(move.lan);
  }
  return extended;
}

/** Material of `side` minus the other side's, in pawns. */
export function materialBalance(fen: string, side: 'w' | 'b'): number {
  let total = 0;
  for (const row of new Chess(fen).board()) {
    for (const piece of row) {
      if (piece) total += (piece.color === side ? 1 : -1) * VALUES[piece.type]!;
    }
  }
  return total;
}
