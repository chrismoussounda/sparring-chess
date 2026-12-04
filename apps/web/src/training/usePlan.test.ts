import type { DailyPlanView } from '@sparring/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playSound } from '../sound.js';
import { fetchPlan } from './api.js';
import { reloadPlan } from './usePlan.js';

vi.mock('../sound.js', () => ({ playSound: vi.fn() }));
vi.mock('./api.js', () => ({ fetchPlan: vi.fn(), saveStreakRule: vi.fn() }));

const done = { day: '2026-12-04', done: true } as DailyPlanView;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.mocked(fetchPlan).mockResolvedValue(done);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('plan fanfare', () => {
  it('waits for the first tap before playing, then plays once a day', async () => {
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });
    await reloadPlan();
    expect(playSound).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('pointerup'));
    window.dispatchEvent(new Event('keydown'));
    expect(playSound).toHaveBeenCalledTimes(1);

    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    await reloadPlan();
    expect(playSound).toHaveBeenCalledTimes(1);
  });
});
