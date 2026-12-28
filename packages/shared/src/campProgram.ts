import { cardStatus, type CardMove } from './drill.js';
import { pgnMoves, type RepertoireColor, type RepertoireMove } from './repertoire.js';
import type { SrsCard } from './srs.js';

export interface CampProgram {
  id: string;
  color: RepertoireColor;
  /** The opening the camp's bot steers to (`OPENINGS`). */
  opening: string;
  /** The idea card (`OPENING_IDEAS`) that explains the plans. */
  idea: string;
  pgn: string;
}

export const CAMP_PROGRAMS: readonly CampProgram[] = [
  {
    id: 'italian-black',
    color: 'black',
    opening: 'italian',
    idea: 'italian-black',
    pgn: `1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 (4. O-O Nf6 5. d3 d6 6. Bg5 h6)
(4. d3 Nf6 5. Ng5 O-O) (4. Nc3 Nf6 5. d3 d6 6. Bg5 h6) (4. Ng5 Qxg5)
(4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O Nge7) (4. d4 exd4 5. O-O d6)
4... Nf6 5. d4 (5. d3 d6 6. O-O O-O) 5... exd4 6. cxd4 (6. e5 d5 7. Bb5 Ne4 8. cxd4 Bb6)
6... Bb4+ 7. Bd2 (7. Nc3 Nxe4 8. O-O Bxc3) 7... Bxd2+ 8. Nbxd2 d5 *`,
  },
];

export const campProgramById = (id: string) => CAMP_PROGRAMS.find((p) => p.id === id);

export const programMoves = (program: CampProgram): RepertoireMove[] =>
  pgnMoves(program.color, program.pgn);

export const CAMP_STAGES = ['understand', 'learn', 'decide', 'play', 'finish', 'check'] as const;
export type CampStage = (typeof CAMP_STAGES)[number];

/** How much of each stage is asked before the next one opens. */
export const CAMP_TARGETS = { decide: 10, play: 3, finish: 3 } as const;

const HELD_DAYS = 7;

/** Known without help, though maybe only since today. */
const isLearned = (card: SrsCard | null) => !!card && card.reps >= 2 && card.scheduledDays >= 1;

/** Recalled over several days: the next review is a week away or more. */
const isHeld = (card: SrsCard | null, now: Date) =>
  !!card && card.scheduledDays >= HELD_DAYS && cardStatus(card, now) === 'later';

export interface CampRecord {
  understood: boolean;
  /** Positions of the opening decided well, games played to the end, won positions won. */
  decided: number;
  played: number;
  finished: number;
}

export interface StageProgress {
  stage: CampStage;
  done: number;
  total: number;
  state: 'done' | 'open' | 'locked';
}

/** `moves` is the player's repertoire: its cards say which moves of the programme are known. */
export function campProgress(
  program: CampProgram,
  moves: readonly CardMove[],
  record: CampRecord,
  now: Date,
): StageProgress[] {
  const cards = new Map(moves.map((move) => [`${move.position}|${move.uci}`, move.card]));
  const own = programMoves(program)
    .filter((move) => move.own)
    .map((move) => cards.get(`${move.position}|${move.uci}`) ?? null);
  const counts: Record<CampStage, [number, number]> = {
    understand: [record.understood ? 1 : 0, 1],
    learn: [own.filter(isLearned).length, own.length],
    decide: [record.decided, CAMP_TARGETS.decide],
    play: [record.played, CAMP_TARGETS.play],
    finish: [record.finished, CAMP_TARGETS.finish],
    check: [own.filter((card) => isHeld(card, now)).length, own.length],
  };
  let open = true;
  return CAMP_STAGES.map((stage) => {
    const [count, total] = counts[stage];
    const done = Math.min(count, total);
    const state = !open ? 'locked' : done === total ? 'done' : 'open';
    open = state === 'done';
    return { stage, done, total, state };
  });
}
