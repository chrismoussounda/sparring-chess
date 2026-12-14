import { expect, it, vi } from 'vitest';
import { useCoachStore } from '../coach/store.js';
import { LOCAL_GAME_KEY } from '../play/gameKeys.js';
import { readStorage, writeStorage } from '../storage.js';
import { useTrainingSession } from '../training/session.js';
import { setDevice } from './device.js';
import { forgetOnSwitch } from './forgetOnSwitch.js';

it('forgets answers and training on a switch, and an unfinished game only for another player', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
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
  writeStorage(LOCAL_GAME_KEY, '{}');

  setDevice({ username: 'ana', token: 'new' });
  expect(useCoachStore.getState().answers.board).toHaveLength(1);
  expect(useTrainingSession.getState().day).toBe('2026-01-01');
  expect(readStorage(LOCAL_GAME_KEY)).toBe('{}');

  setDevice(null);
  setDevice({ username: 'ana', token: null });
  expect(readStorage(LOCAL_GAME_KEY)).toBe('{}');

  setDevice({ username: 'ana.k7', token: null }, { merged: true });
  expect(readStorage(LOCAL_GAME_KEY)).toBe('{}');

  setDevice(null);
  setDevice({ username: 'bob', token: null });
  expect(useCoachStore.getState().answers).toEqual({});
  expect(useTrainingSession.getState().day).toBeNull();
  expect(readStorage(LOCAL_GAME_KEY)).toBeNull();
  vi.unstubAllGlobals();
});
