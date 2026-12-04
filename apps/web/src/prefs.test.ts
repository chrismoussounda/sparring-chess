import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from './prefs.js';

describe('parsePrefs', () => {
  it('falls back to the defaults for missing or broken data', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{oops')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('42')).toEqual(DEFAULT_PREFS);
  });

  it('keeps known values of the right type and drops the rest', () => {
    expect(parsePrefs('{"evalBar":true,"unknown":1}')).toEqual({ ...DEFAULT_PREFS, evalBar: true });
    expect(parsePrefs('{"evalBar":"yes"}')).toEqual(DEFAULT_PREFS);
  });

  it('keeps volumes between 0 and 1', () => {
    expect(parsePrefs('{"soundVolume":3,"voiceVolume":-1}')).toMatchObject({
      soundVolume: 1,
      voiceVolume: 0,
    });
  });
});
