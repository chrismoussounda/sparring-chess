import {
  openingPositions,
  repertoireFromGames,
  starterById,
  starterMoves,
  type OpeningGame,
  type RebuildStore,
  type RepertoireMove,
} from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { rebuildRepertoire } from './repertoire.js';

const game = (pgn: string): OpeningGame => ({
  score: 1,
  playedAt: new Date('2026-12-01'),
  plies: openingPositions(pgn).map((p) => ({ ...p, drop: null, best: null })),
});
const five = (pgn: string) => Array.from({ length: 5 }, () => game(pgn));

function setup(white: RepertoireMove[], games: OpeningGame[]) {
  const saved = { white: [...white], black: [] as RepertoireMove[] };
  const repo: Omit<RebuildStore, 'games'> = {
    moves: async (_id, color) => saved[color],
    change: async (_id, color, { remove, add }) => {
      const gone = new Set(remove.map((m) => `${m.position}|${m.uci}`));
      saved[color] = [...saved[color].filter((m) => !gone.has(`${m.position}|${m.uci}`)), ...add];
      return add.length;
    },
    addFixes: async () => [],
    removedMoves: async () => [],
  };
  const positions = {
    openingGames: async (_id: string, color: string) => (color === 'white' ? games : []),
  };
  return { repo, positions, own: () => saved.white.filter((m) => m.own).map((m) => m.san) };
}

describe('rebuildRepertoire', () => {
  const games = five('1. e4 e5 2. Nf3 Nc6 3. Nc3 Nf6 *');
  const handPicked = repertoireFromGames('white', five('1. e4 e5 2. Nf3 Nc6 3. h3 *')).moves.map(
    ({ line: _line, ...move }) => move,
  );

  it('keeps the moves the player picked', async () => {
    const { repo, positions, own } = setup(handPicked, games);
    await rebuildRepertoire(repo, positions, 'p');
    expect(own()).toEqual(['e4', 'Nf3', 'h3']);
  });

  it('with dropStarters, drops unplayed starter moves but not hand-picked ones', async () => {
    const italian = setup(starterMoves(starterById('italian')!, 8), games);
    await rebuildRepertoire(italian.repo, italian.positions, 'p', true);
    expect(italian.own()).toEqual(['e4', 'Nf3', 'Nc3']);

    const hand = setup(handPicked, games);
    await rebuildRepertoire(hand.repo, hand.positions, 'p', true);
    expect(hand.own()).toEqual(['e4', 'Nf3', 'h3']);
  });
});
