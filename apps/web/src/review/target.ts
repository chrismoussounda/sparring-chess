import type { ReviewItem } from '@sparring/shared';
import { isPuzzleSource } from '@sparring/shared';

export type ReviewTarget =
  | { kind: 'lesson'; id: string }
  | { kind: 'endgameLesson'; lesson: string }
  | { kind: 'ownEndgame'; own: string }
  | { kind: 'opening'; color: 'white' | 'black' }
  | { kind: 'camp'; id: string };

/** Where a card that is not solved on the review board is trained; null for puzzle cards. */
export function reviewTarget(item: ReviewItem): ReviewTarget | null {
  if (isPuzzleSource(item.source)) return null;
  if (item.source === 'lesson') return item.lessonId ? { kind: 'lesson', id: item.lessonId } : null;
  if (item.source === 'opening') return { kind: 'opening', color: item.color ?? 'white' };
  if (item.source === 'camp') return { kind: 'camp', id: item.id };
  return item.lessonId
    ? { kind: 'endgameLesson', lesson: item.lessonId }
    : { kind: 'ownEndgame', own: item.id };
}

export const reviewSide = (item: ReviewItem): 'white' | 'black' =>
  item.color ?? (item.fen.split(' ')[1] === 'b' ? 'black' : 'white');
