import { describe, expect, it } from 'vitest';
import { schedulePuzzle } from './puzzles.js';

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

  it('brings a failed puzzle back soon and starts over', () => {
    const failed = schedulePuzzle({ status: 'fixed', timesFixed: 4 }, false, now);
    expect(failed).toMatchObject({ status: 'improving', timesFixed: 0 });
    expect(failed.nextDueAt.getTime() - now.getTime()).toBe(10 * 60 * 1000);
    expect(schedulePuzzle({ status: 'repeated', timesFixed: 0 }, false, now).status).toBe(
      'repeated',
    );
  });
});
