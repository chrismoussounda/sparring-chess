import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissReadiness, readDismissal } from './readiness.js';

const ready = { ready: true, missing: [], solid: 6, total: 6, stable: true, games: 9 };

describe('readiness dismissal', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembers the progress it was dismissed at, per player', () => {
    expect(readDismissal('ana')).toBeNull();
    dismissReadiness('ana', ready);
    expect(readDismissal('ana')).toEqual({ solid: 6, games: 9 });
    expect(readDismissal('bob')).toBeNull();
  });

  it('ignores a broken entry', () => {
    localStorage.setItem('sparring.readiness.ana', '{"solid":');
    expect(readDismissal('ana')).toBeNull();
    localStorage.setItem('sparring.readiness.ana', '{"solid":"6"}');
    expect(readDismissal('ana')).toBeNull();
  });
});
