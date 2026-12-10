import type { PlanItemView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { minutesLeft, nextStep } from './session.js';

const puzzles: PlanItemView = { kind: 'puzzles', target: 5, progress: 5, done: true };
const endgames: PlanItemView = { kind: 'endgames', target: 1, progress: 0, done: false };
const game: PlanItemView = {
  kind: 'game',
  revenge: true,
  theme: null,
  progress: 0,
  done: false,
};

describe('training session', () => {
  it('goes on to the first step neither done nor skipped', () => {
    const items = [puzzles, endgames, game];
    expect(nextStep(items, [])).toBe(endgames);
    expect(nextStep(items, ['endgames'])).toBe(game);
    expect(nextStep(items, ['endgames', 'game'])).toBeNull();
  });

  it('counts the minutes of the steps left only', () => {
    expect(minutesLeft([puzzles])).toBe(0);
    expect(minutesLeft([puzzles, endgames, game])).toBe(20);
  });
});
