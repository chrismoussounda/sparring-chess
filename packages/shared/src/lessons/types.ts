import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { z } from 'zod';
import { parseUci } from '../chess/game.js';
import type { Language } from '../i18n.js';

export const LESSON_UNITS = [
  'pieces',
  'checkmate',
  'mate-patterns',
  'hanging',
  'forks',
  'pins',
  'skewers',
  'endgames',
  'openings',
] as const;
export type LessonUnit = (typeof LESSON_UNITS)[number];

export type LocalText = Record<Language, string>;
export type Arrow = readonly [from: string, to: string];

/** `safe`: after the move none of the player's pieces can be won. */
export type TryGoal = 'moves' | 'check' | 'mate' | 'safe';

export interface ShowStep {
  kind: 'show';
  fen: string;
  arrows?: readonly Arrow[];
  text: LocalText;
}

export interface TryStep {
  kind: 'try';
  fen: string;
  goal: TryGoal;
  /** For `moves`: the accepted moves in UCI. */
  moves?: readonly string[];
  /** Without it the web asks with the goal's own sentence. */
  text?: LocalText;
  hint?: LocalText;
  /** The Lichess puzzle (CC0) the position comes from, after the opponent's first move. */
  puzzle?: string;
}

export type LessonStep = ShowStep | TryStep;

export interface Lesson {
  id: string;
  unit: LessonUnit;
  /** `drills` closes a unit: one try each, passed with all but one right. */
  kind: 'lesson' | 'drills';
  title: LocalText;
  steps: readonly LessonStep[];
}

export type TryFeedback =
  | { kind: 'right' }
  | { kind: 'illegal' | 'no-check' | 'not-mate' | 'wrong' }
  | { kind: 'hangs'; square: string };

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/** Squares of `color`'s pieces that the other side wins: undefended, or attacked by a cheaper piece. */
export function hangingSquares(chess: Chess, color: Color): Square[] {
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const out: { square: Square; value: number }[] = [];
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type === 'k') continue;
      const attackers = chess.attackers(piece.square, enemy);
      if (attackers.length === 0) continue;
      const cheapest = Math.min(...attackers.map((s) => VALUE[chess.get(s)!.type]));
      const defended = chess.attackers(piece.square, color).length > 0;
      if (!defended || cheapest < VALUE[piece.type]) {
        out.push({ square: piece.square, value: VALUE[piece.type] });
      }
    }
  }
  return out.sort((a, b) => b.value - a.value).map((h) => h.square);
}

export function gradeTry(step: TryStep, uci: string): TryFeedback {
  const chess = new Chess(step.fen);
  const mover = chess.turn();
  try {
    chess.move(parseUci(uci));
  } catch {
    return { kind: 'illegal' };
  }
  const hanging = hangingSquares(chess, mover);
  switch (step.goal) {
    case 'check':
      return chess.inCheck() ? { kind: 'right' } : { kind: 'no-check' };
    case 'mate':
      if (chess.isCheckmate()) return { kind: 'right' };
      return chess.inCheck() ? { kind: 'not-mate' } : { kind: 'no-check' };
    case 'safe':
      return hanging[0] ? { kind: 'hangs', square: hanging[0] } : { kind: 'right' };
    case 'moves':
      if ((step.moves ?? []).includes(uci)) return { kind: 'right' };
      return hanging[0] ? { kind: 'hangs', square: hanging[0] } : { kind: 'wrong' };
  }
}

export const tryIndexes = (lesson: Lesson): number[] =>
  lesson.steps.flatMap((step, i) => (step.kind === 'try' ? [i] : []));

export const drillsPassed = (right: number, total: number) => right >= total - 1;

export const lessonAnswerSchema = z.object({
  idx: z.number().int().min(0).max(40),
  uci: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    .nullable(),
  hints: z.number().int().min(0).max(5),
});
export type LessonAnswer = z.infer<typeof lessonAnswerSchema>;

export const lessonAttemptSchema = z.object({
  answers: z.array(lessonAnswerSchema).max(40),
  ms: z.number().int().min(0).max(3_600_000),
  syncId: z.uuid().optional(),
});
export type LessonAttemptInput = z.infer<typeof lessonAttemptSchema>;

export interface ScoredAnswer {
  idx: number;
  right: boolean;
  hints: number;
}

export interface LessonScore {
  answers: ScoredAnswer[];
  right: number;
  total: number;
  passed: boolean;
}

/** The first answer for every try, in order; null when the run is not a whole one. */
export function scoreLesson(lesson: Lesson, answers: readonly LessonAnswer[]): LessonScore | null {
  const tries = tryIndexes(lesson);
  if (answers.length !== tries.length) return null;
  const scored: ScoredAnswer[] = [];
  for (const [i, answer] of answers.entries()) {
    if (answer.idx !== tries[i]) return null;
    const step = lesson.steps[answer.idx] as TryStep;
    const right = answer.uci !== null && gradeTry(step, answer.uci).kind === 'right';
    scored.push({ idx: answer.idx, right, hints: answer.hints });
  }
  // In drills the hint shows the piece to move, so a hinted answer does not count toward a pass.
  const counts = (a: ScoredAnswer) => a.right && (lesson.kind !== 'drills' || a.hints === 0);
  const right = scored.filter(counts).length;
  const passed = lesson.kind === 'lesson' || drillsPassed(right, tries.length);
  return { answers: scored, right, total: tries.length, passed };
}

export type LessonStatus = 'locked' | 'open' | 'passed';

export interface LessonProgress {
  lessonId: string;
  passed: boolean;
}

/**
 * Units up to the placement's start unit are open; after that a unit opens when the one before
 * has its drills passed. Every lesson and the drills of an open unit are open, so a player can
 * test out of a unit straight away. A unit with a lesson already tried stays open, so a retaken
 * placement with a lower start never locks lessons whose positions are up for review.
 */
export function lessonStatuses(
  lessons: readonly Lesson[],
  progress: readonly LessonProgress[],
  startUnit: LessonUnit,
): Map<string, LessonStatus> {
  const passed = new Set(progress.filter((p) => p.passed).map((p) => p.lessonId));
  const tried = new Set(progress.map((p) => p.lessonId));
  const start = LESSON_UNITS.indexOf(startUnit);
  const statuses = new Map<string, LessonStatus>();
  let previousDone = true;
  for (const [i, unit] of LESSON_UNITS.entries()) {
    const inUnit = lessons.filter((l) => l.unit === unit);
    const open = i <= start || previousDone || inUnit.some((l) => tried.has(l.id));
    for (const lesson of inUnit) {
      statuses.set(lesson.id, passed.has(lesson.id) ? 'passed' : open ? 'open' : 'locked');
    }
    previousDone = inUnit.some((l) => l.kind === 'drills' && passed.has(l.id));
  }
  return statuses;
}

export function unitStatus(
  unit: LessonUnit,
  lessons: readonly Lesson[],
  statuses: ReadonlyMap<string, LessonStatus>,
): LessonStatus {
  const drills = lessons.find((l) => l.unit === unit && l.kind === 'drills');
  const status = drills ? statuses.get(drills.id) : undefined;
  return status ?? 'locked';
}

/**
 * The lesson to suggest: the first one not passed in the first unit not passed, from the
 * placement's start unit on; the units before it only once everything after is done.
 */
export function nextLesson(
  lessons: readonly Lesson[],
  statuses: ReadonlyMap<string, LessonStatus>,
  startUnit: LessonUnit,
): string | null {
  const start = Math.max(0, LESSON_UNITS.indexOf(startUnit));
  for (const unit of [...LESSON_UNITS.slice(start), ...LESSON_UNITS.slice(0, start)]) {
    if (unitStatus(unit, lessons, statuses) !== 'open') continue;
    const next = lessons.find((l) => l.unit === unit && statuses.get(l.id) === 'open');
    if (next) return next.id;
  }
  return null;
}

export interface LearnLessonView {
  id: string;
  kind: Lesson['kind'];
  status: LessonStatus;
  best: number | null;
  total: number;
}

export interface LearnUnitView {
  unit: LessonUnit;
  status: LessonStatus;
  lessons: LearnLessonView[];
}

export interface LearnView {
  startUnit: LessonUnit;
  next: string | null;
  units: LearnUnitView[];
}

export interface LessonAttemptResult {
  right: number;
  total: number;
  passed: boolean;
  status: LessonStatus;
}
