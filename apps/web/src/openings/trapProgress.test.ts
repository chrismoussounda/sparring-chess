import { describe, expect, it } from 'vitest';
import { parseTrapProgress } from './trapProgress.js';

describe('trap progress', () => {
  it('keeps known results per side', () => {
    expect(parseTrapProgress(JSON.stringify({ scholar: { set: 'done', avoid: 'fell' } }))).toEqual({
      scholar: { set: 'done', avoid: 'fell' },
    });
  });

  it('drops unknown results and broken data', () => {
    expect(
      parseTrapProgress(JSON.stringify({ scholar: { set: 'won', avoid: 'avoided' } })),
    ).toEqual({ scholar: { avoid: 'avoided' } });
    expect(parseTrapProgress('{')).toEqual({});
    expect(parseTrapProgress(null)).toEqual({});
  });
});
