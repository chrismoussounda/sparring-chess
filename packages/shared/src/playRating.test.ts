import { describe, expect, it } from 'vitest';
import { initialPlayRating, ratePlayedGame, shownEstimate } from './playRating.js';

describe('play rating', () => {
  const puzzle = { rating: 820, deviation: 90, volatility: 0.06, games: 40 };

  it('starts from the puzzle rating with wide doubt, or the default without one', () => {
    expect(initialPlayRating(puzzle)).toEqual({
      rating: 820,
      deviation: 250,
      volatility: 0.06,
      games: 0,
    });
    expect(initialPlayRating(null)).toMatchObject({ rating: 1500, deviation: 350, games: 0 });
  });

  it('moves with each game against the engine level, a draw in between', () => {
    const start = initialPlayRating(puzzle);
    const win = ratePlayedGame(start, 800, 'win');
    const draw = ratePlayedGame(start, 800, 'draw');
    const loss = ratePlayedGame(start, 800, 'loss');
    expect(win.rating).toBeGreaterThan(draw.rating);
    expect(draw.rating).toBeGreaterThan(loss.rating);
    expect(draw.rating).toBeLessThan(820);
    expect(draw.rating).toBeGreaterThan(800);
    expect(win.deviation).toBeLessThan(start.deviation);
    expect(win.games).toBe(1);
  });

  it('rounds the shown estimate to 50', () => {
    expect(shownEstimate(774)).toBe(750);
    expect(shownEstimate(776)).toBe(800);
  });
});
