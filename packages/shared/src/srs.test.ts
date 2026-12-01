import { describe, expect, it } from 'vitest';
import { reviewCard } from './srs.js';

const now = new Date('2026-12-01T00:00:00Z');
const minutes = (due: string, from = now) => (new Date(due).getTime() - from.getTime()) / 60_000;

describe('reviewCard', () => {
  it('starts a new card with a 10 minute step after a miss and 4 hours after a success', () => {
    expect(minutes(reviewCard(null, 'again', now).due)).toBe(10);
    expect(minutes(reviewCard(null, 'good', now).due)).toBe(240);
  });

  it('graduates a card and brings it back in minutes after a lapse', () => {
    const learnt = reviewCard(
      reviewCard(null, 'good', now),
      'good',
      new Date(now.getTime() + 4 * 3_600_000),
    );
    expect(learnt.state).toBe(2);
    expect(learnt.reps).toBe(2);
    const due = new Date(learnt.due);
    const lapsed = reviewCard(learnt, 'again', due);
    expect(lapsed).toMatchObject({ lapses: 1, lastReview: due.toISOString() });
    expect(minutes(lapsed.due, due)).toBe(10);
  });

  it('keeps the card as plain JSON', () => {
    const card = reviewCard(null, 'easy', now);
    expect(JSON.parse(JSON.stringify(card))).toEqual(card);
  });
});
