import { describe, expect, it } from 'vitest';
import { outcomeOf } from './outcome.js';

describe('outcomeOf', () => {
  it('reads the result from the player side', () => {
    expect(outcomeOf({ result: '1-0', myColor: 'white' })).toBe('win');
    expect(outcomeOf({ result: '1-0', myColor: 'black' })).toBe('loss');
    expect(outcomeOf({ result: '0-1', myColor: 'black' })).toBe('win');
    expect(outcomeOf({ result: '1/2-1/2', myColor: 'white' })).toBe('draw');
  });
});
