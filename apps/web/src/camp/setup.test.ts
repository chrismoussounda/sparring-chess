import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSetup, saveSetup } from './setup.js';

const DEFAULT = { color: 'white', opening: null, elo: 1200, personality: 'human' };

describe('camp setup', () => {
  const stored = new Map<string, string>();
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives back the choices saved', () => {
    expect(loadSetup()).toEqual(DEFAULT);
    const setup = {
      color: 'black',
      opening: 'italian',
      elo: 1600,
      personality: 'limited',
    } as const;
    saveSetup(setup);
    expect(loadSetup()).toEqual(setup);
  });

  it('replaces only the choices that no longer exist', () => {
    saveSetup({ color: 'black', opening: 'gone', elo: 1234, personality: 'limited' });
    expect(loadSetup()).toEqual({ ...DEFAULT, color: 'black', personality: 'limited' });
    for (const broken of ['{', '3', '"x"', '[]']) {
      stored.set('sparring.campSetup', broken);
      expect(loadSetup()).toEqual(DEFAULT);
    }
  });
});
