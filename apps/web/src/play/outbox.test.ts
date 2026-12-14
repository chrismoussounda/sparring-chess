import type { OfflineGame } from '@sparring/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDevice } from '../players/device.js';
import {
  OUTBOX_KEY,
  flushOutbox,
  offlineGameBadges,
  offlineGameStatus,
  pendingOfflineGames,
  queueOfflineGame,
  subscribeOutbox,
} from './outbox.js';

const game = (id: string): OfflineGame => ({
  id,
  color: 'white',
  rating: 1200,
  timeControl: null,
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  setupPlies: 0,
  moves: ['e2e4'],
  over: { result: '0-1', reason: 'resign' },
  startedAt: '2026-12-04T09:00:00.000Z',
  endedAt: '2026-12-04T09:01:00.000Z',
});
const ids = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});
afterEach(() => {
  setDevice(null);
  vi.unstubAllGlobals();
});

describe('offline game outbox', () => {
  it('keeps games only for a known player, once each', () => {
    expect(queueOfflineGame(game(ids[0]!))).toBe(false);
    expect(localStorage.getItem(OUTBOX_KEY)).toBeNull();

    setDevice({ username: 'bob', token: 'bob-token' });
    queueOfflineGame(game(ids[0]!));
    queueOfflineGame(game(ids[0]!));
    expect(pendingOfflineGames()).toBe(1);
  });

  it('drops games the server answered and keeps the rest when it cannot be reached', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    for (const id of ids) queueOfflineGame(game(id));
    const answers = [200, 400, 503];
    const fetcher = vi.fn(async () => new Response('{}', { status: answers.shift() }));

    expect(await flushOutbox(fetcher)).toBe(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[0]).toMatchObject([
      '/api/games/offline',
      { method: 'POST', headers: { authorization: 'Bearer bob-token' } },
    ]);
    expect(pendingOfflineGames()).toBe(1);

    const offline = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await flushOutbox(offline)).toBe(0);
    expect(pendingOfflineGames()).toBe(1);
    expect(await flushOutbox(vi.fn(async () => new Response('{}')))).toBe(1);
    expect(pendingOfflineGames()).toBe(0);
  });

  it('sends without a token for a device that only signed in to the account', async () => {
    setDevice({ username: 'bob', token: null });
    queueOfflineGame(game(ids[0]!));
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    expect(await flushOutbox(fetcher as typeof fetch)).toBe(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('/api/games/offline');
    expect(init).toMatchObject({ credentials: 'include' });
    expect(init.headers).toEqual({
      'content-type': 'application/json',
      'x-sparring-player': 'bob',
    });
  });

  it('sends each game for the player who played it, after the device switched player', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    queueOfflineGame(game(ids[0]!));
    setDevice({ username: 'ann', token: null });
    queueOfflineGame(game(ids[1]!));
    const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    expect(await flushOutbox(fetcher as typeof fetch)).toBe(2);
    expect(fetcher.mock.calls.map(([, init]) => init.headers)).toEqual([
      {
        'content-type': 'application/json',
        'x-sparring-player': 'bob',
        authorization: 'Bearer bob-token',
      },
      { 'content-type': 'application/json', 'x-sparring-player': 'ann' },
    ]);
  });

  it('drops the queued games and their tokens when the device forgets its player', () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    queueOfflineGame(game(ids[0]!));
    setDevice({ username: 'ann', token: null });
    expect(pendingOfflineGames()).toBe(1);
    setDevice(null);
    expect(pendingOfflineGames()).toBe(0);
    expect(localStorage.getItem(OUTBOX_KEY)).not.toContain('bob-token');
  });

  it('keeps the games queued through the account when the session ends', () => {
    setDevice({ username: 'ann', token: null });
    queueOfflineGame(game(ids[0]!));
    setDevice(null);
    expect(pendingOfflineGames()).toBe(1);
  });

  it('tells listeners when a game is queued and when it is sent', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    const listener = vi.fn();
    const stop = subscribeOutbox(listener);
    queueOfflineGame(game(ids[0]!));
    expect(offlineGameStatus(ids[0]!)).toBe('queued');
    await flushOutbox(vi.fn(async () => new Response('{"added":true}')));
    expect(offlineGameStatus(ids[0]!)).toBe('added');
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    queueOfflineGame(game(ids[1]!));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps games for an unknown token or a rate limit, and tells what the server made of each', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    for (const id of ids) queueOfflineGame(game(id));
    for (const status of [401, 429]) {
      expect(await flushOutbox(vi.fn(async () => new Response('{}', { status })))).toBe(0);
      expect(pendingOfflineGames()).toBe(3);
    }
    const answers = [
      new Response('{"added":true}'),
      new Response('{"added":false}'),
      new Response('{}', { status: 400 }),
    ];
    expect(await flushOutbox(vi.fn(async () => answers.shift()!))).toBe(2);
    expect(ids.map(offlineGameStatus)).toEqual(['added', 'recorded', 'refused']);
  });

  it('sends the games behind one whose player the server does not know', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    queueOfflineGame(game(ids[0]!));
    setDevice({ username: 'ann', token: 'ann-token' });
    queueOfflineGame(game(ids[1]!));
    const answers = [new Response('{}', { status: 401 }), new Response('{}')];
    expect(await flushOutbox(vi.fn(async () => answers.shift()!))).toBe(1);
    expect(offlineGameStatus(ids[0]!)).toBe('queued');
    expect(pendingOfflineGames()).toBe(1);
  });

  it('keeps the badges a sent game earned', async () => {
    setDevice({ username: 'bob', token: 'bob-token' });
    queueOfflineGame(game(ids[0]!));
    queueOfflineGame(game(ids[1]!));
    const badge = { key: 'first-mate', earnedAt: '2026-12-04T09:02:00.000Z' };
    const answers = [
      new Response(JSON.stringify({ added: true, badges: [badge] })),
      new Response('{"added":true}'),
    ];
    await flushOutbox(vi.fn(async () => answers.shift()!));
    expect(offlineGameBadges(ids[0]!)).toEqual([badge]);
    expect(offlineGameBadges(ids[1]!)).toEqual([]);
    expect(offlineGameBadges(ids[1]!)).toBe(offlineGameBadges(ids[2]!));
  });
});
