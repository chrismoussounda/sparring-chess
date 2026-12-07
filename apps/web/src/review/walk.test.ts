import type { ReviewItem } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { startWalk } from './walk.js';

const card = (id: string): ReviewItem => ({
  source: 'mistake',
  id,
  fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  dueAt: '2026-12-07T00:00:00.000Z',
});

describe('startWalk', () => {
  it('waits for a list fetched after the walk was asked for', () => {
    expect(startWalk(null, { items: [card('a')] }, 100, 200)).toBeNull();
    expect(startWalk(null, undefined, 300, 200)).toBeNull();
    expect(startWalk(null, { items: [card('b')] }, 300, 200)).toEqual({
      items: [card('b')],
      index: 0,
    });
  });

  it('keeps its cards when the list is refetched mid-walk', () => {
    const walk = { items: [card('a'), card('b'), card('c')], index: 1 };
    expect(startWalk(walk, { items: [card('c')] }, 500, 200)).toBe(walk);
  });
});
