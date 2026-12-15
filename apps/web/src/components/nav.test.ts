import { describe, expect, it } from 'vitest';
import { sectionOf } from './nav.js';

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
