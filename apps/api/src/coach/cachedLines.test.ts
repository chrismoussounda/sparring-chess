import { MemoryStore, type EngineLine } from '@sparring/coach';
import { describe, expect, it } from 'vitest';
import { cachedLines } from './cachedLines.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function engine(answers: EngineLine[][]) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    lines: async () => {
      calls += 1;
      return answers.shift() ?? [];
    },
  };
}

describe('cachedLines', () => {
  it('gives the first line again for the same position', async () => {
    const first: EngineLine = { moves: ['e2e4', 'e7e5'], score: { cp: 30 } };
    const inner = engine([[first], [{ moves: ['d2d4'], score: { cp: 25 } }]]);
    const lines = cachedLines(inner, new MemoryStore(), 'd20');
    expect(await lines.lines(START, 1)).toEqual([first]);
    expect(await lines.lines(START.replace('0 1', '4 9'), 1)).toEqual([first]);
    expect(inner.calls).toBe(1);
  });

  it('asks again after an empty answer', async () => {
    const inner = engine([[], [{ moves: ['e2e4'], score: { cp: 30 } }]]);
    const lines = cachedLines(inner, new MemoryStore(), 'd20');
    expect(await lines.lines(START, 1)).toEqual([]);
    expect(await lines.lines(START, 1)).toHaveLength(1);
    expect(inner.calls).toBe(2);
  });
});
