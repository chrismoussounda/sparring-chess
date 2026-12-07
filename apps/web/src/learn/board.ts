import { legalDests, sideOf, type Lesson, type Side } from '@sparring/shared';
import { Chess, type Square } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import { arrow, circle } from '../components/board/shapes.js';
import { canMove, solutionOf, type LessonRun } from './run.js';

export interface LessonBoard {
  fen: string;
  orientation: Side;
  turn: Side;
  movable: Side | undefined;
  dests: Map<Square, Square[]>;
  lastMove: readonly [string, string] | undefined;
  check: boolean;
  shapes: DrawShape[];
}

const turnOf = (fen: string) => sideOf(new Chess(fen).turn());

/** Tries face the side to move; a show step faces the way of the try that follows it. */
export function orientationAt(lesson: Lesson, index: number): Side {
  const steps = lesson.steps;
  const next = steps.slice(index).find((s) => s.kind === 'try') ?? steps[index];
  return next ? turnOf(next.fen) : 'white';
}

export function lessonBoard(lesson: Lesson, run: LessonRun): LessonBoard {
  const index = Math.min(run.step, lesson.steps.length - 1);
  const step = lesson.steps[index]!;
  const orientation = orientationAt(lesson, index);
  const start = new Chess(step.fen);
  const turn = sideOf(start.turn());
  const base = {
    orientation,
    turn,
    movable: undefined,
    dests: new Map<Square, Square[]>(),
    lastMove: undefined,
    check: start.inCheck(),
    shapes: [] as DrawShape[],
  };
  if (step.kind === 'show') {
    return {
      ...base,
      fen: step.fen,
      shapes: (step.arrows ?? []).map(([from, to]) => arrow(from + to, 'green')),
    };
  }
  const played = run.played;
  if (played?.feedback.kind === 'right') {
    const after = new Chess(step.fen);
    after.move({
      from: played.uci.slice(0, 2),
      to: played.uci.slice(2, 4),
      promotion: played.uci[4],
    });
    return {
      ...base,
      fen: after.fen(),
      turn: sideOf(after.turn()),
      lastMove: [played.uci.slice(0, 2), played.uci.slice(2, 4)],
      check: after.inCheck(),
    };
  }
  const shapes: DrawShape[] = [];
  if (played) shapes.push(arrow(played.uci, 'red'));
  if (played?.feedback.kind === 'hangs') shapes.push(circle(played.feedback.square, 'red'));
  const solution = run.revealed || run.hints > 0 ? solutionOf(step) : null;
  if (solution)
    shapes.push(run.revealed ? arrow(solution, 'green') : circle(solution.slice(0, 2), 'green'));
  const live = canMove(lesson, run);
  return {
    ...base,
    fen: step.fen,
    movable: live ? turn : undefined,
    dests: live ? legalDests(start) : new Map(),
    shapes,
  };
}
