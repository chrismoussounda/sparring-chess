import { Chess } from 'chess.js';
import { z } from 'zod';
import { parseUci } from './chess/game.js';
import type { CoachLevel } from './coach/settings.js';

/** Bumped when the questions change, so a stored result says which set it came from. */
export const PLACEMENT_VERSION = 1;

export const PLACEMENT_SKILLS = [
  'moves',
  'captures',
  'check',
  'mate',
  'free-piece',
  'fork',
] as const;
export type PlacementSkill = (typeof PLACEMENT_SKILLS)[number];

/** The skills "I already know how the pieces move" skips. */
export const BASICS: readonly PlacementSkill[] = ['moves', 'captures'];

/** Where the learning path starts, in path order. */
export const START_UNITS = [
  'pieces',
  'checkmate',
  'mate-patterns',
  'hanging',
  'forks',
  'pins',
] as const;
export type StartUnit = (typeof START_UNITS)[number];

/**
 * `moves`: one of these moves (UCI); `check` / `mate`: any move that gives check or mate.
 * `target` marks the square a `moves` question points at.
 */
export interface PlacementQuestion {
  id: string;
  skill: PlacementSkill;
  fen: string;
  goal: 'moves' | 'check' | 'mate';
  moves?: readonly string[];
  target?: string;
}

/** Two positions per skill, easiest skill first; the player moves the side to move. */
export const PLACEMENT_QUESTIONS: readonly PlacementQuestion[] = [
  {
    id: 'rook-move',
    skill: 'moves',
    fen: '7k/8/8/8/8/8/8/R3K3 w - - 0 1',
    goal: 'moves',
    moves: ['a1a6'],
    target: 'a6',
  },
  {
    id: 'knight-move',
    skill: 'moves',
    fen: '7k/7p/8/8/8/8/8/1N2K3 w - - 0 1',
    goal: 'moves',
    moves: ['b1d2'],
    target: 'd2',
  },
  {
    id: 'pawn-capture',
    skill: 'captures',
    fen: '7k/8/8/3np3/4P3/8/8/4K3 w - - 0 1',
    goal: 'moves',
    moves: ['e4d5'],
    target: 'd5',
  },
  {
    id: 'bishop-capture',
    skill: 'captures',
    fen: '7k/8/8/6r1/8/8/8/2B1K3 w - - 0 1',
    goal: 'moves',
    moves: ['c1g5'],
    target: 'g5',
  },
  { id: 'queen-check', skill: 'check', fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'check' },
  { id: 'knight-check', skill: 'check', fen: '4k3/7p/8/8/4N3/8/8/4K3 w - - 0 1', goal: 'check' },
  { id: 'back-rank-mate', skill: 'mate', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', goal: 'mate' },
  { id: 'queen-mate', skill: 'mate', fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', goal: 'mate' },
  {
    id: 'free-bishop',
    skill: 'free-piece',
    fen: '6k1/1p4pp/2n5/4N3/6b1/8/5PPP/6K1 w - - 0 1',
    goal: 'moves',
    moves: ['e5g4'],
  },
  {
    id: 'free-bishop-file',
    skill: 'free-piece',
    fen: '1r4k1/5ppp/3b4/8/8/8/5PPP/1n1R2K1 w - - 0 1',
    goal: 'moves',
    moves: ['d1d6'],
  },
  {
    id: 'knight-fork',
    skill: 'fork',
    fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
    goal: 'moves',
    moves: ['b5c7'],
  },
  {
    id: 'pawn-fork',
    skill: 'fork',
    fen: '6k1/6pp/3r1n2/8/3PP3/8/6PP/6K1 w - - 0 1',
    goal: 'moves',
    moves: ['e4e5'],
  },
];

/** The questions asked, in order. */
export function placementQuestions(knowsMoves: boolean): readonly PlacementQuestion[] {
  return knowsMoves
    ? PLACEMENT_QUESTIONS.filter((q) => !BASICS.includes(q.skill))
    : PLACEMENT_QUESTIONS;
}

/** Whether `uci` answers the question; an illegal move never does. */
export function gradeAnswer(question: PlacementQuestion, uci: string): boolean {
  const chess = new Chess(question.fen);
  try {
    chess.move(parseUci(uci));
  } catch {
    return false;
  }
  switch (question.goal) {
    case 'moves':
      return (question.moves ?? []).some((m) => m === uci || m === uci.slice(0, 4));
    case 'check':
      return chess.inCheck();
    case 'mate':
      return chess.isCheckmate();
  }
}

export const placementAnswerSchema = z.object({
  id: z.string().max(40),
  /** Null when the player said they don't know. */
  uci: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    .nullable(),
  ms: z.number().int().min(0).max(3_600_000),
});
export type PlacementAnswer = z.infer<typeof placementAnswerSchema>;

export const placementInputSchema = z.object({
  version: z.literal(PLACEMENT_VERSION),
  knowsMoves: z.boolean(),
  answers: z.array(placementAnswerSchema).max(PLACEMENT_QUESTIONS.length),
});
export type PlacementInput = z.infer<typeof placementInputSchema>;

export interface PlacementResult {
  /** How many skills, in order, the player got fully right (the skipped basics count). */
  passed: number;
  engineRating: number;
  puzzleRating: number;
  coachLevel: CoachLevel;
  startUnit: StartUnit;
}

// Indexed by `passed`: a beginner who misses the first question still gets the easiest engine.
const RESULTS: readonly Omit<PlacementResult, 'passed'>[] = [
  { engineRating: 400, puzzleRating: 500, coachLevel: 'every', startUnit: 'pieces' },
  { engineRating: 450, puzzleRating: 600, coachLevel: 'every', startUnit: 'pieces' },
  { engineRating: 500, puzzleRating: 700, coachLevel: 'every', startUnit: 'checkmate' },
  { engineRating: 550, puzzleRating: 800, coachLevel: 'every', startUnit: 'checkmate' },
  { engineRating: 650, puzzleRating: 900, coachLevel: 'every', startUnit: 'mate-patterns' },
  { engineRating: 800, puzzleRating: 1000, coachLevel: 'mistakes', startUnit: 'forks' },
  { engineRating: 1000, puzzleRating: 1150, coachLevel: 'mistakes', startUnit: 'pins' },
];

export const placementResultOf = (passed: number): PlacementResult => ({
  passed,
  ...RESULTS[Math.min(Math.max(passed, 0), RESULTS.length - 1)]!,
});

/**
 * Grades the answers again and finds the result. The answers must follow the questions asked, in
 * order; the check stops at the first miss, so anything after it is refused. Null when they don't.
 */
export function scorePlacement(input: PlacementInput): PlacementResult | null {
  const asked = placementQuestions(input.knowsMoves);
  if (input.answers.length > asked.length) return null;
  const right = new Map<PlacementSkill, number>();
  for (const [i, answer] of input.answers.entries()) {
    const question = asked[i]!;
    if (answer.id !== question.id) return null;
    if (answer.uci === null || !gradeAnswer(question, answer.uci)) {
      if (i !== input.answers.length - 1) return null;
      break;
    }
    right.set(question.skill, (right.get(question.skill) ?? 0) + 1);
  }
  let passed = 0;
  for (const skill of PLACEMENT_SKILLS) {
    const total = PLACEMENT_QUESTIONS.filter((q) => q.skill === skill).length;
    const ok = (input.knowsMoves && BASICS.includes(skill)) || right.get(skill) === total;
    if (!ok) break;
    passed++;
  }
  return placementResultOf(passed);
}

/** A miss ends the check; so does the last question. */
export function placementOver(asked: readonly PlacementQuestion[], answered: boolean[]): boolean {
  return answered.includes(false) || answered.length >= asked.length;
}

export interface PlacementView {
  version: number;
  questions: readonly PlacementQuestion[];
  last: { result: PlacementResult; finishedAt: string } | null;
}
