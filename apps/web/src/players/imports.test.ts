import type { ImportView, PlayerView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { canUnlinkSite, importingFrom, linkedSources } from './imports.js';

const site = (source: ImportView['source'], status: ImportView['status'], games = 0) =>
  ({ source, status, games }) as ImportView;
const player = (fields: Partial<PlayerView>) =>
  ({
    origin: 'sparring',
    chesscomUsername: null,
    lichessUsername: null,
    imports: [],
    ...fields,
  }) as PlayerView;

describe('imports', () => {
  it('lists the linked sites', () => {
    expect(linkedSources(player({}))).toEqual([]);
    expect(linkedSources(player({ lichessUsername: 'bob' }))).toEqual(['lichess']);
  });

  it('names the site being imported, also before its import has started', () => {
    const both = { chesscomUsername: 'bob', lichessUsername: 'bob_l' };
    expect(importingFrom(player({}))).toBeNull();
    expect(importingFrom(player({ ...both, imports: [site('chesscom', 'idle', 9)] }))).toEqual({
      source: 'lichess',
      games: 0,
    });
    const imports = [site('chesscom', 'idle', 9), site('lichess', 'running', 50)];
    expect(importingFrom(player({ ...both, imports }))).toEqual({ source: 'lichess', games: 50 });
    const done = [site('chesscom', 'idle'), site('lichess', 'failed')];
    expect(importingFrom(player({ ...both, imports: done }))).toBeNull();
  });

  it('keeps chess.com for a player named after it', () => {
    expect(canUnlinkSite(player({ origin: 'chesscom' }), 'chesscom')).toBe(false);
    expect(canUnlinkSite(player({ origin: 'chesscom' }), 'lichess')).toBe(true);
    expect(canUnlinkSite(player({}), 'chesscom')).toBe(true);
  });
});
