import type { SyncPlayerView } from '@sparring/shared';
import { expect, it } from 'vitest';
import { mergePlan } from './mergePlan.js';

const player = (handle: string, more: Partial<SyncPlayerView> = {}): SyncPlayerView => ({
  handle,
  displayName: handle,
  chesscomUsername: null,
  lichessUsername: null,
  games: 1,
  ...more,
});

it('pairs the same chess.com or Lichess player and keeps the others apart', () => {
  const here = [
    player('ann', { chesscomUsername: 'ann', lichessUsername: 'bob' }),
    player('sam'),
    player('zoe', { lichessUsername: 'zoe' }),
    player('max', { chesscomUsername: 'max', lichessUsername: 'mia' }),
  ];
  const online = [
    player('bob', { lichessUsername: 'bob' }),
    player('ann', { chesscomUsername: 'ann' }),
    player('sam'),
    player('zed', { lichessUsername: 'zoe' }),
    player('mia', { chesscomUsername: 'mia', lichessUsername: 'mia' }),
  ];
  const plan = mergePlan({ here, online });
  expect(plan.both.map((p) => [p.here.handle, p.online.handle])).toEqual([
    ['ann', 'ann'],
    ['zoe', 'zed'],
  ]);
  expect(plan.here.map((p) => p.handle)).toEqual(['sam', 'max']);
  expect(plan.online.map((p) => p.handle)).toEqual(['bob', 'sam', 'mia']);
});
