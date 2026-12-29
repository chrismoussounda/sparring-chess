import { z } from 'zod';
import type { StructureId } from './camp.js';
import { cardStatus, type CardMove, type DrillCounts } from './drill.js';
import { OPENINGS } from './play/openings.js';
import {
  REPERTOIRE_COLORS,
  positionAfter,
  type RepertoireColor,
  type RepertoireMove,
} from './repertoire.js';
import { reachableChange } from './repertoireRebuild.js';
import type { SrsCard } from './srs.js';

export const programId = (opening: string, color: RepertoireColor) => `${opening}-${color}`;

export function parseProgramId(id: string): { opening: string; color: RepertoireColor } | null {
  const cut = id.lastIndexOf('-');
  const color = REPERTOIRE_COLORS.find((c) => c === id.slice(cut + 1));
  const opening = id.slice(0, Math.max(0, cut));
  return color && OPENINGS.some((o) => o.id === opening) ? { opening, color } : null;
}

export interface CampScale {
  /** Own moves to learn after the opening's first moves. */
  ownMoves: number;
  decide: number;
  play: number;
  finish: number;
}

/** How much a programme asks, by Lichess-scale rating: stronger players meet more theory. */
export function campScale(rating: number): CampScale {
  if (rating < 1400) return { ownMoves: 10, decide: 6, play: 2, finish: 2 };
  if (rating < 1700) return { ownMoves: 16, decide: 10, play: 3, finish: 3 };
  if (rating < 2000) return { ownMoves: 24, decide: 12, play: 3, finish: 4 };
  return { ownMoves: 36, decide: 15, play: 4, finish: 5 };
}

export const CAMP_STAGES = ['understand', 'learn', 'decide', 'play', 'finish', 'check'] as const;
export type CampStage = (typeof CAMP_STAGES)[number];

const HELD_DAYS = 7;

/** Known without help, though maybe only since today. */
const isLearned = (card: SrsCard | null) => !!card && card.reps >= 2 && card.scheduledDays >= 1;

/** Recalled a week after the review before, and not missed then: a miss is due again within minutes. */
const isHeld = (card: SrsCard | null, now: Date) =>
  !!card &&
  card.elapsedDays >= HELD_DAYS &&
  card.scheduledDays >= HELD_DAYS &&
  cardStatus(card, now) === 'later';

export interface CampRecord {
  understood: boolean;
  /** Stages finished once: one of them never opens again. */
  reached: number;
  /** Positions of the opening decided well, games played to the end, won positions won. */
  decided: number;
  played: number;
  finished: number;
  /** Won positions the player threw away in their games and has not won again here yet. */
  winnable: number;
}

/** How many of the opponent's replies are asked about after the last move of a line. */
export const DECIDE_REPLIES = 4;

/** The own moves that end the programme's lines, the most met first. */
export function lineEnds<T extends RepertoireMove>(lines: readonly T[]): T[] {
  const answered = new Set(lines.map((move) => move.position));
  const seen = new Set<string>();
  return lines.filter((move) => {
    const after = positionAfter(move.position, move.uci);
    if (!move.own || answered.has(after) || seen.has(after)) return false;
    seen.add(after);
    return true;
  });
}

export interface StageProgress {
  stage: CampStage;
  done: number;
  total: number;
  state: 'done' | 'open' | 'locked';
}

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

export function campProgress(
  program: { rating: number; lines: readonly CardMove[] },
  record: CampRecord,
  now: Date,
): StageProgress[] {
  const own = program.lines.filter((move) => move.own).map((move) => move.card);
  const scale = campScale(program.rating);
  const counts: Record<CampStage, [number, number]> = {
    understand: [record.understood ? 1 : 0, 1],
    learn: [own.filter(isLearned).length, own.length],
    decide: [record.decided, Math.min(scale.decide, lineEnds(program.lines).length * 2)],
    play: [record.played, scale.play],
    finish: [record.finished, Math.min(scale.finish, record.finished + record.winnable)],
    check: [own.filter((card) => isHeld(card, now)).length, own.length],
  };
  let open = true;
  return CAMP_STAGES.map((stage, i) => {
    const [count, total] = counts[stage];
    const done = Math.min(count, total);
    const passed = i < record.reached || (open && done === total);
    const state = passed ? 'done' : open ? 'open' : 'locked';
    open = state === 'done';
    return { stage, done, total, state };
  });
}

/** What taking the programme's lines into the repertoire changes there. */
export interface CampAdoption {
  /** Own moves of the programme the repertoire lacks. */
  missing: number;
  /** Own moves both have, trained later here: the repertoire takes their cards. */
  trained: number;
  /** The first position where both play another move, and the own moves the change removes. */
  conflict: { program: string; repertoire: string; removed: number } | null;
}

const lastReview = (move: CardMove) => Date.parse(move.card?.lastReview ?? '') || 0;

export function campAdoption(
  lines: readonly CardMove[],
  repertoire: readonly CardMove[],
): CampAdoption & {
  change: { remove: RepertoireMove[]; add: RepertoireMove[]; deleted: RepertoireMove[] };
} {
  const known = new Map(repertoire.map((move) => [keyOf(move), move]));
  const answers = new Map(lines.filter((m) => m.own).map((m) => [m.position, m]));
  const replaced = repertoire.filter(
    (move) => move.own && (answers.get(move.position)?.uci ?? move.uci) !== move.uci,
  );
  const add = lines.filter((move) => !known.has(keyOf(move)));
  const trained = lines.filter((move) => {
    const mine = known.get(keyOf(move));
    return move.own && !!mine && lastReview(move) > lastReview(mine);
  });
  const { remove, add: added } = reachableChange(repertoire, replaced, add);
  const first = lines.flatMap((move) => {
    const mine = replaced.find((m) => m.position === move.position);
    return move.own && mine ? [{ program: move.san, repertoire: mine.san }] : [];
  })[0];
  return {
    missing: add.filter((move) => move.own).length,
    conflict: first ? { ...first, removed: remove.filter((move) => move.own).length } : null,
    trained: trained.length,
    // Put back with the newer card: the repertoire keeps the row of a move it already has.
    change: { remove: [...remove, ...trained], add: [...added, ...trained], deleted: replaced },
  };
}

export const campProgramRequestSchema = z.object({
  opening: z.enum(OPENINGS.map((o) => o.id) as [string, ...string[]]),
  color: z.enum(REPERTOIRE_COLORS),
});
export type CampProgramRequest = z.infer<typeof campProgramRequestSchema>;

export const campAdoptSchema = z.object({
  /** Replaces the repertoire's own moves that differ from the programme's. */
  replace: z.boolean().default(false),
});

/** GET /camp/programs */
export interface CampProgramView {
  id: string;
  opening: string;
  color: RepertoireColor;
  rating: number;
  /** `building` while the lines are chosen, which takes a minute or two. */
  state: 'building' | 'failed' | 'ready';
  stages: StageProgress[];
  /** The moves to learn or to review now, and when the next ones come back. */
  drill: DrillCounts;
  adoption: CampAdoption;
  /** The idea card (`OPENING_IDEAS`) of the opening, and the pawn structures its lines lead to. */
  idea: string | null;
  structures: { id: StructureId; mine: boolean }[];
}

/** GET /camp/openings: one opening the player can study, from one side. */
export interface CampOpeningView {
  opening: string;
  color: RepertoireColor;
  /** The player's games that reached it, and their average score in them, 0–1. */
  games: number;
  score: number | null;
}
