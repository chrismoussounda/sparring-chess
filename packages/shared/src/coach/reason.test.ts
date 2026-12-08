import { describe, expect, it } from 'vitest';
import { asksForReason, moveReasonTextSchema, MOVE_REASON_MAX } from './reason.js';

describe('asksForReason', () => {
  const ask = (playerMoves: number, clockMs: number | null = null, newcomer = true) =>
    asksForReason({ newcomer, playerMoves, clockMs });

  it('asks newcomers every fifth move', () => {
    expect([0, 1, 4, 5, 6, 10].map((n) => ask(n))).toEqual([
      false,
      false,
      false,
      true,
      false,
      true,
    ]);
  });

  it('never asks other players or on a short clock', () => {
    expect(ask(5, null, false)).toBe(false);
    expect(ask(5, 59_000)).toBe(false);
    expect(ask(5, 60_000)).toBe(true);
  });
});

describe('moveReasonTextSchema', () => {
  it('trims and caps the reason', () => {
    expect(moveReasonTextSchema.parse('  I attack the queen ')).toBe('I attack the queen');
    expect(moveReasonTextSchema.safeParse('  ').success).toBe(false);
    expect(moveReasonTextSchema.safeParse('x'.repeat(MOVE_REASON_MAX + 1)).success).toBe(false);
  });
});
