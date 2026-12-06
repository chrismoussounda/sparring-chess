import { describe, expect, it } from 'vitest';
import {
  adaptiveRating,
  newAdaptiveLevel,
  nextAdaptiveLevel,
  type AdaptiveLevel,
} from './adaptive.js';

const play = (level: AdaptiveLevel, ...results: ('win' | 'draw' | 'loss')[]) =>
  results.reduce(nextAdaptiveLevel, level);

describe('adaptive level', () => {
  it('steps up after two wins in a row and down after two losses', () => {
    const start = newAdaptiveLevel(600);
    expect(play(start, 'win')).toEqual({ rating: 600, wins: 1, losses: 0, streak: 1 });
    expect(play(start, 'win', 'win')).toEqual({ rating: 650, wins: 2, losses: 0, streak: 0 });
    expect(play(start, 'loss', 'loss')).toEqual({ rating: 550, wins: 0, losses: 2, streak: 0 });
  });

  it('needs a fresh run after each step, and a draw or the other result breaks the run', () => {
    const start = newAdaptiveLevel(600);
    expect(play(start, 'win', 'win', 'win').rating).toBe(650);
    expect(play(start, 'win', 'loss', 'win').rating).toBe(600);
    expect(play(start, 'loss', 'draw', 'loss').rating).toBe(600);
    expect(play(start, 'win', 'draw').streak).toBe(0);
  });

  it('never goes below 400 and rounds a level set by hand to a step', () => {
    expect(play(newAdaptiveLevel(), 'loss', 'loss').rating).toBe(400);
    expect(adaptiveRating(737)).toBe(750);
    expect(adaptiveRating(5000)).toBe(2800);
    expect(newAdaptiveLevel().rating).toBe(400);
  });
});
