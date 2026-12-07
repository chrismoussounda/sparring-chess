import {
  gradeTry,
  type Lesson,
  type LessonAnswer,
  type LessonStep,
  type TryFeedback,
  type TryStep,
} from '@sparring/shared';
import { Chess } from 'chess.js';

export interface LessonRun {
  step: number;
  answers: LessonAnswer[];
  /** Hints taken on the current try before its first answer. */
  hints: number;
  played: { uci: string; feedback: TryFeedback } | null;
  /** Drills give one go: after a miss the try is over and its answer shown. */
  revealed: boolean;
}

export const startRun = (): LessonRun => ({
  step: 0,
  answers: [],
  hints: 0,
  played: null,
  revealed: false,
});

export const currentStep = (lesson: Lesson, run: LessonRun): LessonStep | undefined =>
  lesson.steps[run.step];

export const runOver = (lesson: Lesson, run: LessonRun) => run.step >= lesson.steps.length;

export function solutionOf(step: TryStep): string | null {
  if (step.goal === 'moves') return step.moves?.[0] ?? null;
  for (const move of new Chess(step.fen).moves({ verbose: true })) {
    const uci = move.from + move.to + (move.promotion ?? '');
    if (gradeTry(step, uci).kind === 'right') return uci;
  }
  return null;
}

const answered = (run: LessonRun) => run.answers.some((a) => a.idx === run.step);

function withAnswer(run: LessonRun, uci: string | null): LessonAnswer[] {
  if (answered(run)) return run.answers;
  return [...run.answers, { idx: run.step, uci, hints: Math.min(run.hints, 5) }];
}

export function canMove(lesson: Lesson, run: LessonRun): boolean {
  const step = currentStep(lesson, run);
  return step?.kind === 'try' && !run.revealed && run.played?.feedback.kind !== 'right';
}

export function play(lesson: Lesson, run: LessonRun, uci: string): LessonRun {
  const step = currentStep(lesson, run);
  if (step?.kind !== 'try' || !canMove(lesson, run)) return run;
  const feedback = gradeTry(step, uci);
  return {
    ...run,
    answers: withAnswer(run, uci),
    played: { uci, feedback },
    revealed: lesson.kind === 'drills' && feedback.kind !== 'right',
  };
}

export function takeHint(run: LessonRun): LessonRun {
  return { ...run, hints: run.hints + 1 };
}

/** Gives up on the current try: it counts as missed and the answer is shown. */
export function reveal(lesson: Lesson, run: LessonRun): LessonRun {
  if (!canMove(lesson, run)) return run;
  return { ...run, answers: withAnswer(run, null), revealed: true };
}

/** A show step can always be left; a try once it is solved or shown. */
export function canAdvance(lesson: Lesson, run: LessonRun): boolean {
  const step = currentStep(lesson, run);
  if (!step) return false;
  return step.kind === 'show' || run.revealed || run.played?.feedback.kind === 'right';
}

export function advance(lesson: Lesson, run: LessonRun): LessonRun {
  if (!canAdvance(lesson, run)) return run;
  return { ...run, step: run.step + 1, hints: 0, played: null, revealed: false };
}

export type StepMark = 'done' | 'missed' | 'current' | 'todo';

/**
 * A try is done when its first answer was right, and in drills given without a hint; a show step
 * once it has been left.
 */
export function stepMarks(lesson: Lesson, run: LessonRun): StepMark[] {
  return lesson.steps.map((step, i) => {
    if (i === run.step) return 'current';
    if (i > run.step) return 'todo';
    if (step.kind === 'show') return 'done';
    const answer = run.answers.find((a) => a.idx === i);
    const right = !!answer?.uci && gradeTry(step, answer.uci).kind === 'right';
    return right && (lesson.kind !== 'drills' || answer.hints === 0) ? 'done' : 'missed';
  });
}
