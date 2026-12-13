import { describe, expect, it } from 'vitest';
import { repertoireFromGames, type HabitFix, type OpeningGame } from './gameRepertoire.js';
import { openingPositions } from './games/positions.js';
import type { RepertoireMove } from './repertoire.js';
import { rebuildFromGames, type RebuildStore } from './repertoireRebuild.js';
import { starterById, starterMoves } from './starters.js';

const game = (pgn: string, analysis: Record<number, { drop: number; best: string }> = {}) => ({
  score: 1,
  playedAt: new Date('2026-12-01'),
  plies: openingPositions(pgn).map((p) => ({
    ...p,
    drop: analysis[p.ply]?.drop ?? null,
    best: analysis[p.ply]?.best ?? null,
  })),
});

function store(
  moves: RepertoireMove[],
  games: OpeningGame[],
  removed: { position: string; uci: string }[] = [],
) {
  let saved = [...moves];
  const fixes: HabitFix[] = [];
  const fills: boolean[] = [];
  const fake: RebuildStore = {
    games: async () => games,
    moves: async () => saved,
    change: async (_player, _color, { remove, add, fill }) => {
      fills.push(fill ?? false);
      const gone = new Set(remove.map((m) => `${m.position}|${m.uci}`));
      saved = [...saved.filter((m) => !gone.has(`${m.position}|${m.uci}`)), ...add];
      return add.length;
    },
    addFixes: async (_player, _color, added) => {
      fixes.push(...added);
      return added.map((f) => f.position);
    },
    removedMoves: async () => removed,
  };
  return { fake, fixes, fills, own: () => saved.filter((m) => m.own).map((m) => m.san) };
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

  it('with keep and dropStarters, drops unplayed starter moves but keeps other own moves', async () => {
    const starter = store(italian, games);
    await rebuildFromGames(starter.fake, 'p', 'white', { keep: true, dropStarters: true });
    expect(starter.own()).toEqual(['e4', 'Nf3', 'Nc3']);

    const h3 = repertoireFromGames(
      'white',
      Array.from({ length: 5 }, () => game('1. e4 e5 2. Nf3 Nc6 3. h3 *')),
    ).moves.map(({ line: _line, ...move }) => move);
    const hand = store(h3, games);
    await rebuildFromGames(hand.fake, 'p', 'white', { keep: true, dropStarters: true });
    expect(hand.own()).toEqual(['e4', 'Nf3', 'h3']);
  });

  it('with keep, leaves out a move the player deleted', async () => {
    const deleted = repertoireFromGames('white', games).moves.find((m) => m.san === 'Nc3')!;
    const { fake, fills, own } = store(italian.slice(0, 2), games, [deleted]);
    await rebuildFromGames(fake, 'p', 'white', { keep: true });
    expect(own()).toEqual(['e4', 'Nf3']);
    expect(fills).toEqual([true]);

    const manual = store(italian.slice(0, 2), games, [deleted]);
    await rebuildFromGames(manual.fake, 'p', 'white');
    expect(manual.own()).toContain('Nc3');
    expect(manual.fills).toEqual([false]);
  });

  describe('habit fixes', () => {
    const h6 = Array.from({ length: 3 }, () =>
      game('1. e4 e5 2. Nf3 h6 *', { 4: { drop: 5, best: 'f8c5' } }),
    );
    const nc6 = repertoireFromGames(
      'black',
      Array.from({ length: 5 }, () => game('1. e4 e5 2. Nf3 Nc6 *')),
    ).moves.map(({ line: _line, ...move }) => move);

    it('with keep, saves no fix whose habit is not the move kept there', async () => {
      const { fake, fixes, own } = store(nc6, h6);
      expect((await rebuildFromGames(fake, 'p', 'black', { keep: true })).fixes).toEqual([]);
      expect(fixes).toEqual([]);
      expect(own()).toContain('Nc6');
    });

    it('with keep, saves the fix where the repertoire plays the habit or nothing', async () => {
      const { fake, fixes } = store([], h6);
      await rebuildFromGames(fake, 'p', 'black', { keep: true });
      expect(fixes.map((f) => f.fix.san)).toEqual(['Bc5']);
    });

    it('without keep, replaces the move and saves the fix', async () => {
      const { fake, fixes, own } = store(nc6, h6);
      await rebuildFromGames(fake, 'p', 'black');
      expect(own()).toContain('h6');
      expect(fixes.map((f) => f.habit.san)).toEqual(['h6']);
    });
  });
});
