import { describe, expect, it } from 'vitest';
import { engineAcceptsDraw, engineThinkTime } from './decisions.js';

const tenPlusFive = { initialMs: 600_000, incrementMs: 5_000 };

describe('engineThinkTime', () => {
  it('moves faster in the opening than in the middlegame', () => {
    const at = (ply: number) =>
      engineThinkTime({ timeControl: tenPlusFive, remainingMs: 600_000, ply, random: () => 0.5 });
    expect(at(4)).toBeLessThan(at(30));
  });

  it('never spends more than an eighth of the remaining time', () => {
    const think = engineThinkTime({
      timeControl: tenPlusFive,
      remainingMs: 2_000,
      ply: 40,
      random: () => 1,
    });
    expect(think).toBeLessThanOrEqual(250);
  });

  it('stays within a couple of seconds when untimed', () => {
    for (const random of [() => 0, () => 1]) {
      const think = engineThinkTime({ timeControl: null, remainingMs: null, ply: 40, random });
      expect(think).toBeGreaterThanOrEqual(400);
      expect(think).toBeLessThanOrEqual(2_500);
    }
  });
});

describe('engineAcceptsDraw', () => {
  it('accepts when losing at any time', () => {
    expect(engineAcceptsDraw(-250, 4)).toBe(true);
  });

  it('accepts a level position only after the opening', () => {
    expect(engineAcceptsDraw(0, 10)).toBe(false);
    expect(engineAcceptsDraw(0, 40)).toBe(true);
    expect(engineAcceptsDraw(150, 40)).toBe(false);
  });
});
