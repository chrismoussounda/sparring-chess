import {
  learnView,
  lessonById,
  tryIndexes,
  VISION_GAMES,
  type LearnView,
  type TryStep,
} from '@sparring/shared';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedLearnView,
  cachedVisionView,
  keepLearnView,
  keepVisionView,
  saveLessonOffline,
  saveVisionOffline,
} from './offline.js';
import { pendingLearn } from './outbox.js';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

const drills = lessonById('pieces-drills')!;
const rightAnswers = tryIndexes(drills).map((idx) => ({
  idx,
  uci: (drills.steps[idx] as TryStep).moves![0]!,
  hints: 0,
}));

describe('offline learning', () => {
  it('rebuilds the cached path, so a broken or missing one is ignored', () => {
    expect(cachedLearnView('ana')).toBeUndefined();
    localStorage.setItem('sparring.learnView.ana', '{"units":');
    expect(cachedLearnView('ana')).toBeUndefined();
    const view = learnView([{ lessonId: 'rook-and-bishop', passed: true, best: 2 }], 'pieces');
    keepLearnView('ana', view);
    expect(cachedLearnView('ana')).toEqual(view);
  });

  it('queues a lesson run and moves the path on', () => {
    const queryClient = new QueryClient();
    keepLearnView('ana', learnView([], 'pieces'));
    const result = saveLessonOffline(queryClient, 'ana', drills, { answers: rightAnswers, ms: 1 });
    expect(result).toEqual({ right: 5, total: 5, passed: true, status: 'passed', queued: true });
    expect(pendingLearn('ana')).toBe(1);
    const after = queryClient.getQueryData<LearnView>(['learn', 'ana'])!;
    expect(after.units[1]!.status).toBe('open');
    expect(cachedLearnView('ana')).toEqual(after);
  });

  it('still answers with no path seen yet', () => {
    const wrong = rightAnswers.map((a) => ({ ...a, uci: null }));
    const result = saveLessonOffline(new QueryClient(), 'ana', drills, { answers: wrong, ms: 1 });
    expect(result).toMatchObject({ right: 0, passed: false, status: 'open', queued: true });
    expect(() =>
      saveLessonOffline(new QueryClient(), 'ana', drills, { answers: [], ms: 1 }),
    ).toThrow();
  });

  it('queues a vision score and keeps best, last and plays as the server does', () => {
    const queryClient = new QueryClient();
    expect(cachedVisionView('ana')).toBeUndefined();
    keepVisionView('ana', { games: [{ game: 'find-square', best: 10, last: 10, plays: 1 }] });
    expect(cachedVisionView('ana')!.games).toHaveLength(VISION_GAMES.length);

    const worse = saveVisionOffline(queryClient, 'ana', 'find-square', { score: 8, ms: 30_000 });
    expect(worse).toEqual({
      game: 'find-square',
      best: 10,
      last: 8,
      plays: 2,
      newBest: false,
      queued: true,
    });
    const better = saveVisionOffline(queryClient, 'ana', 'find-square', { score: 11, ms: 30_000 });
    expect(better).toMatchObject({ best: 11, plays: 3, newBest: true });
    const first = saveVisionOffline(queryClient, 'ana', 'knight-route', { score: 0, ms: 60_000 });
    expect(first).toMatchObject({ best: 0, plays: 1, newBest: false });
    expect(pendingLearn('ana')).toBe(3);
    expect(cachedVisionView('ana')!.games.find((g) => g.game === 'find-square')).toMatchObject({
      best: 11,
      last: 11,
    });
  });
});
