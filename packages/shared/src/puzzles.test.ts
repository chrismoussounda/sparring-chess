import { describe, expect, it } from 'vitest';
import { judgeMove, schedulePuzzle, sessionTotals } from './puzzles.js';

const now = new Date('2026-12-01T00:00:00Z');
const days = (d: Date) => (d.getTime() - now.getTime()) / 86_400_000;

describe('schedulePuzzle', () => {
  it('spaces solved puzzles further apart until the mistake is fixed', () => {
    const first = schedulePuzzle({ status: 'new', timesFixed: 0 }, true, now);
    expect(first).toMatchObject({ status: 'improving', timesFixed: 1 });
    expect(days(first.nextDueAt)).toBe(1);
    const third = schedulePuzzle({ status: 'improving', timesFixed: 2 }, true, now);
    expect(third).toMatchObject({ status: 'fixed', timesFixed: 3 });
    expect(days(third.nextDueAt)).toBe(7);
    expect(days(schedulePuzzle(third, true, now).nextDueAt)).toBe(21);
    expect(days(schedulePuzzle({ status: 'fixed', timesFixed: 9 }, true, now).nextDueAt)).toBe(21);
  });

  it('brings a puzzle solved with hints back the next day without counting it', () => {
    const helped = schedulePuzzle({ status: 'fixed', timesFixed: 4 }, true, now, 2);
    expect(helped).toMatchObject({ status: 'improving', timesFixed: 4 });
    expect(days(helped.nextDueAt)).toBe(1);
    expect(schedulePuzzle({ status: 'new', timesFixed: 0 }, true, now, 1).status).toBe('new');
  });

  it('brings a failed puzzle back soon and starts over', () => {
    const failed = schedulePuzzle({ status: 'fixed', timesFixed: 4 }, false, now);
    expect(failed).toMatchObject({ status: 'improving', timesFixed: 0 });
    expect(failed.nextDueAt.getTime() - now.getTime()).toBe(10 * 60 * 1000);
    expect(schedulePuzzle({ status: 'repeated', timesFixed: 0 }, false, now).status).toBe(
      'repeated',
    );
  });
});

describe('judgeMove', () => {
  // The owner's puzzle from move 28 vs Ankur2B: Qe2 and Bf4 keep the balance like dxe6.
  const step = [
    { uci: 'd5e6', win: 55.1 },
    { uci: 'd1e2', win: 54.1 },
    { uci: 'c1f4', win: 54.1 },
  ];

  it('accepts the best move and any move that keeps the result', () => {
    expect(judgeMove(step, 'd5e6', 30)).toBe('best');
    expect(judgeMove(step, 'd1e2', 30)).toBe('good');
  });

  it('needs a live evaluation for a move the lines do not rule out', () => {
    expect(judgeMove(step, 'f3f4', 30)).toBe('unknown');
  });

  it('rejects moves worse than the threshold or below a weak last line', () => {
    const sharp = [
      { uci: 'h3h4', win: 99 },
      { uci: 'e3d2', win: 13.2 },
      { uci: 'e3d3', win: 13.2 },
    ];
    expect(judgeMove(sharp, 'e3d3', 8)).toBe('wrong');
    expect(judgeMove(sharp, 'e3f2', 8)).toBe('wrong');
  });

  it('knows every move when the lines cover all legal moves', () => {
    expect(judgeMove(step.slice(0, 2), 'c1f4', 2)).toBe('wrong');
  });
});

describe('sessionTotals', () => {
  const attempt = (puzzleId: string, success: boolean, hints = 0) => ({
    puzzleId,
    success,
    hints,
    timeMs: 1000,
    status: 'improving' as const,
  });

  it('counts each puzzle by its first attempt', () => {
    expect(
      sessionTotals([
        attempt('a', true),
        attempt('b', true, 2),
        attempt('c', false),
        attempt('d', false),
        attempt('c', true),
        attempt('d', false),
      ]),
    ).toEqual({
      puzzles: 4,
      firstTry: 1,
      withHints: 1,
      failed: 2,
      solvedLater: 1,
      fixed: 0,
      timeMs: 6000,
    });
  });

  it('counts a puzzle fixed in the session once', () => {
    const fixed = { ...attempt('a', true), status: 'fixed' as const };
    expect(sessionTotals([fixed, fixed]).fixed).toBe(1);
  });
});
