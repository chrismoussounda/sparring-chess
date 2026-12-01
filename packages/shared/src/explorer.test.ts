import { describe, expect, it } from 'vitest';
import { lichessExplorerQuerySchema, ratingBucket } from './explorer.js';

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('ratingBucket', () => {
  it('picks the group a rating falls in', () => {
    expect(ratingBucket(650)).toBe(0);
    expect(ratingBucket(1000)).toBe(1000);
    expect(ratingBucket(1599)).toBe(1400);
    expect(ratingBucket(2400)).toBe(2200);
    expect(ratingBucket(2900)).toBe(2500);
  });
});

describe('lichessExplorerQuerySchema', () => {
  it('reads speeds as a comma list and the rating as a number', () => {
    expect(
      lichessExplorerQuerySchema.parse({ fen: start, rating: '1450', speeds: 'blitz,rapid,blitz' }),
    ).toEqual({ fen: start, rating: 1450, speeds: ['blitz', 'rapid'] });
  });

  it('refuses a bad position or an unknown speed', () => {
    expect(lichessExplorerQuerySchema.safeParse({ fen: 'nonsense' }).success).toBe(false);
    expect(lichessExplorerQuerySchema.safeParse({ fen: start, speeds: 'fast' }).success).toBe(
      false,
    );
  });
});
