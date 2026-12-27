import { APP_VERSION } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { startingVersion } from './seen.js';

describe('startingVersion', () => {
  it('keeps the version saved', () => {
    expect(startingVersion('0.3.0', true)).toBe('0.3.0');
    expect(startingVersion('0.3.0', false)).toBe('0.3.0');
  });

  it('shows every news to a player from before it was saved', () => {
    expect(startingVersion(null, true)).toBe('0.1.0');
    expect(startingVersion('broken', true)).toBe('0.1.0');
  });

  it('shows none to a new visitor', () => {
    expect(startingVersion(null, false)).toBe(APP_VERSION);
  });
});
