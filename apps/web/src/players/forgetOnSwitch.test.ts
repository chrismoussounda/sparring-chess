import { expect, it } from 'vitest';
import { useCoachStore } from '../coach/store.js';
import { useTrainingSession } from '../training/session.js';
import { setDevice } from './device.js';
import { forgetOnSwitch } from './forgetOnSwitch.js';

it('forgets answers and training for another player only', () => {
  setDevice({ username: 'ana', token: null });
  forgetOnSwitch();
  useCoachStore.getState().addAnswer('board', {
    id: '1',
    question: 'q',
    text: 'a',
    pending: false,
    fens: [],
  });
  useTrainingSession.getState().start('2026-01-01', 'puzzles');

  setDevice({ username: 'ana', token: 'new' });
  expect(useCoachStore.getState().answers.board).toHaveLength(1);
  expect(useTrainingSession.getState().day).toBe('2026-01-01');

  setDevice({ username: 'bob', token: null });
  expect(useCoachStore.getState().answers).toEqual({});
  expect(useTrainingSession.getState().day).toBeNull();
});
