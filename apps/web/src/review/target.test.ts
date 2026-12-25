import type { ReviewItem } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { reviewSide, reviewTarget } from './target.js';

const START = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const item = (over: Partial<ReviewItem>): ReviewItem => ({
  source: 'mistake',
  id: 'x',
  fen: START,
  dueAt: '2026-12-07T00:00:00.000Z',
  ...over,
});

describe('reviewTarget', () => {
  it('leaves puzzle cards on the review board', () => {
    expect(reviewTarget(item({ source: 'mistake' }))).toBeNull();
    expect(reviewTarget(item({ source: 'chance' }))).toBeNull();
    expect(reviewTarget(item({ source: 'lichess' }))).toBeNull();
  });

  it('opens a lesson position in its lesson', () => {
    expect(reviewTarget(item({ source: 'lesson', id: 'rook:2', lessonId: 'rook' }))).toEqual({
      kind: 'lesson',
      id: 'rook',
    });
  });

  it('tells an endgame lesson from an endgame of the player', () => {
    expect(
      reviewTarget(item({ source: 'endgame', id: 'lesson:lucena', lessonId: 'lucena' })),
    ).toEqual({ kind: 'endgameLesson', lesson: 'lucena' });
    const own = '0b6f3f2e-6b0a-4c4e-9a52-5d2f0f1a7c11';
    expect(reviewTarget(item({ source: 'endgame', id: own }))).toEqual({
      kind: 'ownEndgame',
      own,
    });
  });

  it('opens an opening move in the drill of its colour', () => {
    expect(reviewTarget(item({ source: 'camp', id: 'card-1' }))).toEqual({
      kind: 'camp',
      id: 'card-1',
    });
    expect(reviewTarget(item({ source: 'opening', color: 'black' }))).toEqual({
      kind: 'opening',
      color: 'black',
    });
  });
});

describe('reviewSide', () => {
  it('uses the repertoire colour when there is one, else the side to move', () => {
    expect(reviewSide(item({ color: 'white' }))).toBe('white');
    expect(reviewSide(item({}))).toBe('black');
  });
});
