import { describe, expect, it } from 'vitest';
import { isBoardPath, sectionOf } from './nav.js';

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
    ['/camp', 'train'],
    ['/u/mchris105/progress', 'progress'],
    ['/games/abc', 'progress'],
    ['/account/verify', 'account'],
    ['/privacy', 'account'],
    ['/connect-app', 'account'],
    ['/playground', 'home'],
  ])('%s is in %s', (path, section) => {
    expect(sectionOf(path)).toBe(section);
  });
});

describe('isBoardPath', () => {
  it.each([
    ['/board', true],
    ['/puzzles', false],
    ['/review', false],
    ['/openings', false],
    ['/openings/drill', true],
    ['/games/abc', true],
    ['/learn/knight-fork', true],
    ['/learn/vision/abc', true],
    ['/learn', false],
    ['/learn/openings', false],
    ['/learn/vision', false],
    ['/endgames', false],
    ['/u/mchris105', false],
    ['/', false],
  ])('%s: %s', (path, board) => {
    expect(isBoardPath(path)).toBe(board);
  });
});
