import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS } from '../prefs.js';
import { coachSettings } from './settings.js';

describe('coachSettings', () => {
  it('uses simple words for new players until they choose', () => {
    expect(coachSettings(DEFAULT_PREFS, 'en', true).simple).toBe(true);
    expect(coachSettings(DEFAULT_PREFS, 'fr', false).simple).toBe(false);
    expect(coachSettings({ ...DEFAULT_PREFS, coachSimple: 'off' }, 'en', true).simple).toBe(false);
    expect(coachSettings({ ...DEFAULT_PREFS, coachSimple: 'on' }, 'en', false)).toEqual({
      level: 'mistakes',
      tone: 'encouraging',
      lang: 'en',
      simple: true,
      guide: false,
    });
  });

  it('asks guided questions of new players until they choose', () => {
    expect(coachSettings(DEFAULT_PREFS, 'en', true).guide).toBe(true);
    expect(coachSettings(DEFAULT_PREFS, 'en', false).guide).toBe(false);
    expect(coachSettings({ ...DEFAULT_PREFS, coachGuide: 'off' }, 'en', true).guide).toBe(false);
    expect(coachSettings({ ...DEFAULT_PREFS, coachGuide: 'on' }, 'en', false).guide).toBe(true);
  });
});
