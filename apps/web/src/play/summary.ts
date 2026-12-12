import { moveAccuracy, type GameDetail, type MoveReview, type Side } from '@sparring/shared';

export const COUNTED = ['inaccuracy', 'mistake', 'blunder'] as const;
type Counted = (typeof COUNTED)[number];

export interface MoveSummary {
  accuracy: number;
  counts: Record<Counted, number>;
}

function summarize(moves: { class: string; accuracy: number }[]): MoveSummary | null {
  if (moves.length === 0) return null;
  const accuracy = moves.reduce((sum, m) => sum + m.accuracy, 0) / moves.length;
  const counts = Object.fromEntries(
    COUNTED.map((cls) => [cls, moves.filter((m) => m.class === cls).length]),
  ) as Record<Counted, number>;
  return { accuracy, counts };
}

/** What the coach graded during the game: a quicker search, and only the moves it got to. */
export function liveSummary(reviews: readonly MoveReview[]): MoveSummary | null {
  return summarize(reviews.map((r) => ({ class: r.class, accuracy: r.accuracy })));
}

/** The stored game's full analysis, the same numbers the game review shows. */
export function storedSummary(game: GameDetail): MoveSummary | null {
  const mine = game.moves.filter((m) => sideToMove(m.fen) === game.myColor);
  const summary = summarize(
    mine.map((m) => ({ class: m.classification, accuracy: moveAccuracy(m.winBefore, m.winAfter) })),
  );
  const accuracy = game.accuracy[game.myColor];
  return summary && accuracy !== null ? { ...summary, accuracy } : summary;
}

const sideToMove = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

/**
 * What the voice says at the end: the result once, then the numbers. While the full analysis runs
 * only the result is said; once it has been, the review's numbers follow alone.
 */
export const summarySpeech = (
  result: string,
  stats: readonly string[],
  { pending, resultSaid }: { pending: boolean; resultSaid: boolean },
): string[] => (pending ? [result] : resultSaid ? [...stats] : [result, ...stats]);
