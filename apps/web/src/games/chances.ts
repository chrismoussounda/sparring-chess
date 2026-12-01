import { isError, type MoveClass, type MoveExplanation, type MoveView } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { ideaName } from './explain.js';
import { MARKS } from './marks.js';
import { moveNumber, type Review } from './review.js';

const CHANCE_CLASSES = new Set<MoveClass>(['mistake', 'blunder', 'missed-win']);

export interface Chance {
  error: MoveView;
  reply: MoveView;
  /** `missed` when the reply gave back half of what the error offered or more; `partly` when it kept more but was an error itself. */
  outcome: 'punished' | 'partly' | 'missed';
}

/** The error played at `ply` and whether the reply made it pay. */
export function chanceAt(moves: readonly MoveView[], ply: number): Chance | null {
  const error = moves.find((m) => m.ply === ply);
  const reply = moves.find((m) => m.ply === ply + 1);
  if (!error || !reply || error.note || !CHANCE_CLASSES.has(error.classification)) return null;
  const gain = error.winBefore - error.winAfter;
  const lost = reply.winBefore - reply.winAfter;
  const outcome =
    lost >= gain / 2 ? 'missed' : isError(reply.classification) ? 'partly' : 'punished';
  return { error, reply, outcome };
}

/** What the opponent's error offered, told to the player who let it go. */
export function chanceText(t: TFunction, move: string, explanation: MoveExplanation | null) {
  switch (explanation?.kind) {
    case 'loses': {
      const { piece, pawns } = explanation;
      const what = piece
        ? t(`explain.piece.${piece.type}`, { square: piece.square })
        : t('explain.material', { count: pawns });
      return t('review.chance.loses', { move, what });
    }
    case 'allows':
      return explanation.motif
        ? t('review.chance.allows', { move, idea: ideaName(t, explanation.motif) })
        : t('review.chance.any', { move });
    case 'mateAllowed':
      return t('review.chance.mate', { move, count: explanation.pawns });
    default:
      return t('review.chance.any', { move });
  }
}

export const moveLabel = (
  review: Review,
  san: (s: string) => string,
  move: MoveView,
  mark = true,
) =>
  `${moveNumber(move.ply)} ${san(review.moves[move.ply - 1]?.san ?? move.uci)}${(mark && MARKS[move.classification]?.mark) || ''}`;
