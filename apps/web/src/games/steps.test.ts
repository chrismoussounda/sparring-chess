import type { CoachStep } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { stepShapes } from './steps.js';

const step: CoachStep = {
  text: 'The knight jumps to d5.',
  line: 'played',
  plies: 1,
  arrows: [
    { from: 'c3', to: 'd5', color: 'danger' },
    { from: 'e7', to: 'e5', color: 'good' },
  ],
  squares: [
    { square: 'd4', color: 'idea' },
    { square: 'g7', color: 'plan' },
  ],
  fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  lastMove: null,
};

describe('stepShapes', () => {
  it('draws arrows and circles in the coach colours', () => {
    expect(stepShapes(step)).toEqual([
      { orig: 'c3', dest: 'd5', brush: 'red' },
      { orig: 'e7', dest: 'e5', brush: 'green' },
      { orig: 'd4', brush: 'yellow' },
      { orig: 'g7', brush: 'blue' },
    ]);
  });
});
