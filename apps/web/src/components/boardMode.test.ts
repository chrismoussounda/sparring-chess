import { describe, expect, it } from 'vitest';
import { holdBoardScreen, useBoardMode } from './boardMode.js';

describe('holdBoardScreen', () => {
  it('keeps board mode on while any board screen is held', () => {
    const first = holdBoardScreen();
    const second = holdBoardScreen();
    first();
    expect(useBoardMode.getState().screens).toBe(1);
    second();
    expect(useBoardMode.getState().screens).toBe(0);
  });
});
