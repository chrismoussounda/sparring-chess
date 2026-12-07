import { describe, expect, it } from 'vitest';
import { isBoardRoute, sectionOf } from './nav.js';

describe('sectionOf', () => {
  it.each([
    ['/', 'home'],
    ['/play', 'play'],
    ['/board', 'play'],
    ['/scout/1f0c', 'play'],
    ['/learn', 'train'],
    ['/learn/knight-fork', 'train'],
    ['/learn/vision', 'train'],
    ['/review', 'train'],
    ['/puzzles', 'train'],
    ['/openings/drill', 'train'],
    ['/endgames', 'train'],
    ['/u/mchris105/progress', 'progress'],
    ['/games/abc', 'progress'],
    ['/account/verify', 'account'],
    ['/privacy', 'account'],
    ['/playground', 'home'],
  ])('%s is in %s', (path, section) => {
    expect(sectionOf(path)).toBe(section);
  });
});

describe('isBoardRoute', () => {
  it('shrinks the sidebar on board screens only', () => {
    expect(
      [
        '/play',
        '/board',
        '/games/x',
        '/puzzles',
        '/openings/drill',
        '/openings/traps',
        '/endgames',
        '/learn/pin',
        '/learn/vision/find-square',
        '/review',
      ].every(isBoardRoute),
    ).toBe(true);
    expect(
      [
        '/',
        '/learn',
        '/learn/vision',
        '/learn/openings',
        '/openings',
        '/u/x/progress',
        '/account',
        '/scout',
      ].some(isBoardRoute),
    ).toBe(false);
  });
});
