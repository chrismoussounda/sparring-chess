import {
  THINKING_STEPS,
  parseUci,
  positionKey,
  type RoutinePlan,
  type ThinkingStep,
} from '@sparring/shared';
import { winningMoves, type RoutineAnswers } from '@sparring/tactics';
import { Chess } from 'chess.js';

/** The steps a run walks through: the plan's, minus those the position gives nothing to check. */
export function routineSteps(
  plan: RoutinePlan,
  answers: Pick<RoutineAnswers, 'pieces'>,
  hasLast: boolean,
): ThinkingStep[] {
  const steps = plan.kind === 'focus' ? plan.steps : THINKING_STEPS;
  return steps.filter(
    (step) => (step !== 'change' || hasLast) && (step !== 'plan' || answers.pieces.length > 0),
  );
}

const MAX_ANSWERS = 6;

export interface Chip {
  key: string;
  san: string;
  answer: boolean;
}

/**
 * Forcing moves to find among quiet ones: a few of the side's checks, captures and threats mixed
 * with as many quiet legal moves (at least two), so picking every chip never scores well.
 */
export function forcingChips(
  fen: string,
  forcing: readonly string[],
  prefix: string,
  random: () => number = Math.random,
): Chip[] {
  const answers = forcing.slice(0, MAX_ANSWERS);
  const quiet = shuffle(
    new Chess(fen).moves().filter((san) => !forcing.includes(san)),
    random,
  ).slice(0, Math.max(2, Math.min(4, answers.length)));
  return shuffle(
    [
      ...answers.map((san) => ({ key: `${prefix}${san}`, san, answer: true })),
      ...quiet.map((san) => ({ key: `${prefix}${san}`, san, answer: false })),
    ],
    random,
  );
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The same position with the other side to move, as `routineAnswers` sees it for the opponent;
 * null when the side to move is in check, since passing would leave its king attacked.
 */
export function passTurn(fen: string): string | null {
  if (new Chess(fen).inCheck()) return null;
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flipped = parts.join(' ');
  try {
    new Chess(flipped);
    return flipped;
  } catch {
    return null;
  }
}

export interface RoutineStart {
  fen: string;
  last: { fen: string; uci: string } | null;
}

/** The position after the first `count` moves, with the move that led to it. */
export function routineAt(startFen: string, moves: readonly string[], count: number): RoutineStart {
  const chess = new Chess(startFen);
  let last: RoutineStart['last'] = null;
  for (const uci of moves.slice(0, count)) {
    const before = chess.fen();
    chess.move(parseUci(uci));
    last = { fen: before, uci };
  }
  return { fen: chess.fen(), last };
}

/**
 * The routine at `fen`, reached after the first `count` moves; once a takeback has undone those
 * moves, at `fen` alone.
 */
export function routineAtPosition(
  startFen: string,
  moves: readonly string[],
  count: number,
  fen: string,
): RoutineStart {
  if (moves.length >= count) {
    const start = routineAt(startFen, moves, count);
    if (positionKey(start.fen) === positionKey(fen)) return start;
  }
  return { fen, last: null };
}

/** Whether a move needs the blunder check: only when it lets the opponent mate or win material. */
export function needsBlunderCheck(fen: string, uci: string): boolean {
  const chess = new Chess(fen);
  chess.move(parseUci(uci));
  return !chess.isGameOver() && winningMoves(chess.fen()).length > 0;
}

export interface Candidate {
  uci: string;
  /** The player's win chances after it; undefined while the engine checks it. */
  win?: number | null;
}

export function verdict(c: Candidate, best: { win: number } | null | undefined) {
  if (c.win == null || !best) return 'unknown';
  const loss = best.win - c.win;
  return loss <= 5 ? 'good' : loss <= 15 ? 'playable' : 'bad';
}
