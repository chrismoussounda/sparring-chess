import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDevice } from '../players/device.js';
import {
  flushLearnOutbox,
  learnOutboxKey,
  pendingLearn,
  queueLessonAttempt,
  queueVisionScore,
} from './outbox.js';

const at = '2026-12-07T09:00:00.000Z';
const lessonRun = { id: 'check', answers: [{ idx: 1, uci: 'e2e4', hints: 0 }], ms: 9_000, at };
const visionPlay = { game: 'find-square' as const, score: 12, ms: 30_000, at };

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  setDevice({ username: 'ana', token: 'ana-token' });
});
afterEach(() => {
  setDevice(null);
  vi.unstubAllGlobals();
});

const ok = (body: object) => async (_url: string, _init: RequestInit) =>
  new Response(JSON.stringify(body));

describe('learn outbox', () => {
  it('keeps each player’s runs apart', () => {
    queueLessonAttempt('ana', lessonRun);
    queueVisionScore('ana', visionPlay);
    queueVisionScore('bob', visionPlay);
    expect(pendingLearn('ana')).toBe(2);
    expect(pendingLearn('bob')).toBe(1);
  });

  it('sends the device player’s runs in one request and empties the queue', async () => {
    queueLessonAttempt('ana', lessonRun);
    queueVisionScore('ana', visionPlay);
    queueVisionScore('bob', visionPlay);
    const fetcher = vi.fn(ok({ lessons: 1, vision: 1 }));
    expect(await flushLearnOutbox(fetcher as typeof fetch)).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('/api/learn/sync');
    expect(init).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer ana-token' },
    });
    expect(JSON.parse(init.body as string)).toEqual({
      lessons: [{ ...lessonRun, syncId: expect.any(String) }],
      vision: [{ ...visionPlay, syncId: expect.any(String) }],
    });
    expect(pendingLearn('ana')).toBe(0);
    expect(localStorage.getItem(learnOutboxKey('ana'))).toBeNull();
    expect(pendingLearn('bob')).toBe(1);
    expect(await flushLearnOutbox(fetcher as typeof fetch)).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps the runs when the server cannot take them now, drops them when it refuses', async () => {
    queueLessonAttempt('ana', lessonRun);
    const offline = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await flushLearnOutbox(offline)).toBe(0);
    for (const status of [503, 401, 429]) {
      expect(await flushLearnOutbox(async () => new Response('{}', { status }))).toBe(0);
    }
    expect(pendingLearn('ana')).toBe(1);
    expect(await flushLearnOutbox(async () => new Response('{}', { status: 400 }))).toBe(0);
    expect(pendingLearn('ana')).toBe(0);
  });

  it('keeps a run queued while the request was out', async () => {
    queueLessonAttempt('ana', lessonRun);
    const later = { ...visionPlay, score: 3 };
    const fetcher = vi.fn(async () => {
      queueVisionScore('ana', later);
      return new Response(JSON.stringify({ lessons: 1, vision: 0 }));
    });
    expect(await flushLearnOutbox(fetcher)).toBe(1);
    expect(pendingLearn('ana')).toBe(1);
    const second = vi.fn(ok({ lessons: 0, vision: 1 }));
    await flushLearnOutbox(second as typeof fetch);
    expect(JSON.parse(second.mock.calls[0]![1]!.body as string)).toEqual({
      lessons: [],
      vision: [{ ...later, syncId: expect.any(String) }],
    });
  });

  it('resends a run with the same sync id, and gives each run its own', async () => {
    queueLessonAttempt('ana', lessonRun);
    queueLessonAttempt('ana', lessonRun);
    const lost = vi.fn(
      async (_url: string, _init: RequestInit) => new Response('', { status: 502 }),
    );
    await flushLearnOutbox(lost as typeof fetch);
    await flushLearnOutbox(lost as typeof fetch);
    const ids = lost.mock.calls.map(([, init]) =>
      (JSON.parse(init.body as string) as { lessons: { syncId: string }[] }).lessons.map(
        (run) => run.syncId,
      ),
    );
    expect(ids[1]).toEqual(ids[0]);
    expect(new Set(ids[0]).size).toBe(2);
  });

  it('keeps the sync id the run was first sent with', async () => {
    const syncId = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
    queueLessonAttempt('ana', { ...lessonRun, syncId });
    const fetcher = vi.fn(ok({ lessons: 0, vision: 0 }));
    await flushLearnOutbox(fetcher as typeof fetch);
    expect(JSON.parse(fetcher.mock.calls[0]![1].body as string)).toMatchObject({
      lessons: [{ syncId }],
    });
  });

  it('drops only the runs that no longer read', () => {
    localStorage.setItem(
      learnOutboxKey('ana'),
      JSON.stringify({ lessons: [lessonRun, { id: 'check' }], vision: [visionPlay] }),
    );
    expect(pendingLearn('ana')).toBe(2);
    localStorage.setItem(learnOutboxKey('ana'), '{broken');
    expect(pendingLearn('ana')).toBe(0);
  });

  it('sends nothing without a player', async () => {
    queueLessonAttempt('ana', lessonRun);
    setDevice(null);
    const fetcher = vi.fn(ok({}));
    expect(await flushLearnOutbox(fetcher as typeof fetch)).toBe(0);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
