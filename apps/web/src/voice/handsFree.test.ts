import { describe, expect, it } from 'vitest';
import { afterHandsFree } from './handsFree.js';

describe('afterHandsFree', () => {
  it('listens again after a silence', () => {
    expect(afterHandsFree(0, { kind: 'silence', ms: 5000 })).toEqual({
      quickSilences: 0,
      pause: false,
    });
  });

  it('pauses after three silences in a row that end at once', () => {
    const quick = { kind: 'silence', ms: 40 } as const;
    expect(afterHandsFree(0, quick)).toEqual({ quickSilences: 1, pause: false });
    expect(afterHandsFree(1, quick)).toEqual({ quickSilences: 2, pause: false });
    expect(afterHandsFree(2, quick)).toEqual({ quickSilences: 0, pause: true });
  });

  it('starts counting again after a real silence or a phrase', () => {
    expect(afterHandsFree(2, { kind: 'silence', ms: 3000 }).quickSilences).toBe(0);
    expect(afterHandsFree(2, { kind: 'heard', alternatives: ['e4'] })).toEqual({
      quickSilences: 0,
      pause: false,
    });
  });

  it('pauses on an error', () => {
    expect(afterHandsFree(0, { kind: 'error', error: 'not-allowed' })).toEqual({
      quickSilences: 0,
      pause: true,
    });
  });
});
