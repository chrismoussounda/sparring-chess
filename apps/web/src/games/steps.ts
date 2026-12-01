import type { CoachStep, StepColor } from '@sparring/shared';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';

const BRUSHES: Record<StepColor, string> = {
  good: 'green',
  danger: 'red',
  idea: 'yellow',
  plan: 'blue',
};

/** The step's arrows, and its squares as circles. */
export function stepShapes(step: CoachStep): DrawShape[] {
  return [
    ...step.arrows.map((arrow) => ({
      orig: arrow.from as Key,
      dest: arrow.to as Key,
      brush: BRUSHES[arrow.color],
    })),
    ...step.squares.map((square) => ({
      orig: square.square as Key,
      brush: BRUSHES[square.color],
    })),
  ];
}
