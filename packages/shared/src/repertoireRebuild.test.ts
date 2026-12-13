import { describe, expect, it } from 'vitest';
import type { OpeningGame } from './gameRepertoire.js';
import { openingPositions } from './games/positions.js';
import type { RepertoireMove } from './repertoire.js';
import { rebuildFromGames, type RebuildStore } from './repertoireRebuild.js';
import { starterById, starterMoves } from './starters.js';

const game = (pgn: string): OpeningGame => ({
  score: 1,
  playedAt: new Date('2026-12-01'),
  plies: openingPositions(pgn).map((p) => ({ ...p, drop: null, best: null })),
});

function store(moves: RepertoireMove[], games: OpeningGame[]) {
  let saved = [...moves];
  const fake: RebuildStore = {
    games: async () => games,
    moves: async () => saved,
    change: async (_player, _color, { remove, add }) => {
      const gone = new Set(remove.map((m) => `${m.position}|${m.uci}`));
      saved = [...saved.filter((m) => !gone.has(`${m.position}|${m.uci}`)), ...add];
      return add.length;
    },
    addFixes: async () => [],
  };
  return { fake, own: () => saved.filter((m) => m.own).map((m) => m.san) };
}

describe('rebuildFromGames', () => {
  const italian = starterMoves(starterById('italian')!, 8);
  const games = Array.from({ length: 5 }, () => game('1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 *'));

  it('replaces a move the games do not play and drops what it cut off', async () => {
    const { fake, own } = store(italian, games);
    const result = await rebuildFromGames(fake, 'p', 'white');
    expect(own()).toContain('Nc3');
    expect(own()).not.toContain('Bc4');
    expect(result.replaced).toBe(1);
  });

  it('with dropStarters, drops the starter lines the games never reach', async () => {
    const { fake, own } = store(italian, games);
    await rebuildFromGames(fake, 'p', 'white', { dropStarters: true });
    expect(own()).toEqual(['e4', 'Nf3', 'Nc3']);
  });

  it('with keep, leaves a move the repertoire plays and fills only the gaps', async () => {
    const { fake, own } = store(italian.slice(0, 2), games);
    const result = await rebuildFromGames(fake, 'p', 'white', { keep: true });
    expect(own()).toEqual(['e4', 'Nf3', 'Nc3']);
    expect(result.replaced).toBe(0);

    const kept = store(italian, games);
    expect((await rebuildFromGames(kept.fake, 'p', 'white', { keep: true })).added).toBe(0);
    expect(kept.own()).toEqual(italian.filter((m) => m.own).map((m) => m.san));
  });
});
