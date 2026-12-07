import { describe, expect, it } from 'vitest';
import { greetingKey } from './greeting.js';

describe('greetingKey', () => {
  it('splits the day at noon and 6 pm', () => {
    expect(greetingKey(0)).toBe('morning');
    expect(greetingKey(11)).toBe('morning');
    expect(greetingKey(12)).toBe('afternoon');
    expect(greetingKey(17)).toBe('afternoon');
    expect(greetingKey(18)).toBe('evening');
  });
});
