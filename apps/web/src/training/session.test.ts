import type { PlanItemView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { minutesLeft, nextStep, openStep, useTrainingSession } from './session.js';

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

  it('starts the session on the step opened from its row, or moves to it', () => {
    useTrainingSession.getState().stop();
    openStep('2026-12-10', endgames);
    expect(useTrainingSession.getState()).toMatchObject({ day: '2026-12-10', current: 'endgames' });
    useTrainingSession.getState().skip('endgames');
    openStep('2026-12-10', game);
    expect(useTrainingSession.getState()).toMatchObject({ current: 'game', skipped: ['endgames'] });
    openStep('2026-12-10', puzzles);
    expect(useTrainingSession.getState().current).toBe('game');
  });

  it('takes a skipped step back when it is opened from its row', () => {
    useTrainingSession.getState().stop();
    openStep('2026-12-10', endgames);
    useTrainingSession.getState().skip('endgames');
    openStep('2026-12-10', game);
    openStep('2026-12-10', endgames);
    expect(useTrainingSession.getState()).toMatchObject({ current: 'endgames', skipped: [] });
  });
});
