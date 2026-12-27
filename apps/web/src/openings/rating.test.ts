import type { ImportView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { siteRating } from './rating.js';

const site = (source: ImportView['source'], ratings: ImportView['ratings']): ImportView => ({
  source,
  username: 'me',
  status: 'idle',
  error: null,
  lastSyncAt: null,
  ratings,
  games: 0,
  more: false,
});

describe('siteRating', () => {
  it('takes rapid first, from any site', () => {
    expect(
      siteRating([site('chesscom', { blitz: 900 }), site('lichess', { rapid: 1500, blitz: 1400 })]),
    ).toBe(1500);
  });

  it('falls back to the next time class', () => {
    expect(siteRating([site('chesscom', { bullet: 700, blitz: 900 })])).toBe(900);
  });

  it('is null before any site rating was read', () => {
    expect(siteRating([site('chesscom', null)])).toBeNull();
    expect(siteRating([])).toBeNull();
  });
});
