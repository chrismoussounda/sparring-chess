import { scoreToCp, tryIndexes, type Lesson, type TryStep } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { EnginePool } from './pool.js';

/** An unlisted move within a pawn of the best listed one is as good. */
export const RIVAL_MARGIN = 100;

export interface MoveRival {
  lesson: string;
  idx: number;
  fen: string;
  listed: { move: string; cp: number } | null;
  rivals: { move: string; cp: number }[];
}

/** A lesson that asks for a queen does not count a rook or knight on the same square. */
const underpromotes = (move: string, listed: readonly string[] = []) =>
  move.length === 5 && listed.includes(`${move.slice(0, 4)}q`);

/**
 * Scores every legal move of each `moves` try and returns the tries where a move that is not
 * listed scores about as well as the best listed one.
 */
export async function findMoveRivals(
  pool: EnginePool,
  lessons: readonly Lesson[],
  depth = 14,
): Promise<MoveRival[]> {
  const jobs = lessons.flatMap((lesson) =>
    tryIndexes(lesson)
      .map((idx) => ({ lesson: lesson.id, idx, step: lesson.steps[idx] as TryStep }))
      .filter(({ step }) => step.goal === 'moves'),
  );
  const results = await Promise.all(
    jobs.map(async ({ lesson, idx, step }): Promise<MoveRival | null> => {
      const legal = new Chess(step.fen).moves().length;
      // What an earlier position left in the hash moves a shallow score, and which engine gets
      // which position changes from one run to the next: each try starts from an empty hash.
      const { lines } = await pool.withEngine(async (engine) => {
        await engine.newGame();
        return engine.analyse(step.fen, { limit: { depth }, multiPv: legal });
      });
      const scored = lines.flatMap((l) =>
        l.pv[0] ? [{ move: l.pv[0], cp: scoreToCp(l.score) }] : [],
      );
      const listed = scored.filter((s) => step.moves?.includes(s.move));
      const best = listed.length ? Math.max(...listed.map((s) => s.cp)) : null;
      const rivals = scored.filter(
        (s) =>
          !step.moves?.includes(s.move) &&
          !underpromotes(s.move, step.moves) &&
          (best === null || s.cp >= best - RIVAL_MARGIN),
      );
      if (best !== null && rivals.length === 0) return null;
      const top = listed.find((s) => s.cp === best) ?? null;
      return { lesson, idx, fen: step.fen, listed: top, rivals };
    }),
  );
  return results.filter((r): r is MoveRival => r !== null);
}
