import { describe, expect, it } from 'vitest';
import { toLichess } from './rating.js';
import { deeperScout, scoutAction, scoutIsStale, scoutRating } from './scout.js';

const now = new Date('2026-12-03T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe('scout', () => {
  it('keeps the deeper depth', () => {
    expect(deeperScout('quick', 'deep')).toBe('deep');
    expect(deeperScout('standard', 'quick')).toBe('standard');
  });

  it('is stale after a week or before its first build', () => {
    expect(scoutIsStale(null, now)).toBe(true);
    expect(scoutIsStale(daysAgo(6), now)).toBe(false);
    expect(scoutIsStale(daysAgo(8), now)).toBe(true);
  });

  it('fetches a new, failed or stale scout', () => {
    expect(scoutAction(null, 'quick', now)).toBe('fetch');
    expect(scoutAction({ status: 'failed', depth: 'quick', builtAt: null }, 'quick', now)).toBe(
      'fetch',
    );
    expect(scoutAction({ status: 'ready', depth: 'deep', builtAt: daysAgo(8) }, 'quick', now)).toBe(
      'fetch',
    );
  });

  it('only runs the engine for a deeper depth on a fresh scout', () => {
    const ready = { status: 'ready' as const, builtAt: daysAgo(1) };
    expect(scoutAction({ ...ready, depth: 'quick' }, 'standard', now)).toBe('analyse');
    expect(scoutAction({ ...ready, depth: 'deep' }, 'standard', now)).toBeNull();
    expect(scoutAction({ ...ready, depth: 'quick' }, 'quick', now)).toBeNull();
  });

  it('leaves a running scout alone', () => {
    expect(
      scoutAction({ status: 'analysing', depth: 'quick', builtAt: null }, 'deep', now),
    ).toBeNull();
  });

  it("reads their rating for the game's time class on the Lichess scale", () => {
    const chesscom = { source: 'chesscom' as const, ratings: { blitz: 596, rapid: 948 } };
    const blitz = { initialMs: 180_000, incrementMs: 2000 };
    expect(scoutRating(chesscom, blitz)).toBe(toLichess(596, 'blitz'));
    expect(scoutRating(chesscom, null)).toBe(toLichess(948, 'rapid'));
    expect(scoutRating({ source: 'lichess', ratings: { blitz: 1394 } }, null)).toBe(1394);
    expect(scoutRating({ source: 'lichess', ratings: {} }, blitz)).toBeNull();
  });
});
