import { describe, expect, it } from 'vitest';
import { verdictShown } from './revengeVerdict.js';

const result = { ply: 12, outcome: 'repeated', played: 'Bd6', fen: 'x' } as const;

describe('verdictShown', () => {
  it("shows the verdict until the player's next move", () => {
    expect(verdictShown(result, 12, false)).toBe(true);
    expect(verdictShown(result, 13, false)).toBe(true);
    expect(verdictShown(result, 14, false)).toBe(false);
  });

  it('shows it again at game over', () => {
    expect(verdictShown(result, 30, true)).toBe(true);
  });
});
