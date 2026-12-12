import { describe, expect, it } from 'vitest';
import { openingPositions } from './games/positions.js';
import {
  fixProgress,
  habitFixes,
  rebuildChanges,
  rebuildPreview,
  repertoireFromGames,
  verdictOf,
  type OpeningGame,
} from './gameRepertoire.js';
import { starterById, starterMoves } from './starters.js';

/** A game from its moves; `drops` gives the win points lost by the move at a ply, `best` the engine move. */
function game(
  pgn: string,
  score = 1,
  analysis: Record<number, { drop: number; best: string }> = {},
  playedAt = new Date('2026-12-01'),
): OpeningGame {
  return {
    score,
    playedAt,
    plies: openingPositions(pgn).map((p) => ({
      ...p,
      drop: analysis[p.ply]?.drop ?? null,
      best: analysis[p.ply]?.best ?? null,
    })),
  };
}

const times = (n: number, make: () => OpeningGame) => Array.from({ length: n }, make);
const sans = (moves: { san: string }[]) => moves.map((m) => m.san);

describe('repertoireFromGames', () => {
  it('takes the move the player plays most and the replies they meet often', () => {
    const games = [
      ...times(5, () => game('1. e4 e5 2. Nf3 Nc6 *', 1)),
      ...times(2, () => game('1. e4 c6 2. d4 d5 *', 0)),
      ...times(3, () => game('1. d4 d5 2. c4 e6 *', 0.5)),
      game('1. c4 e5 *'),
    ];
    const { moves, own } = repertoireFromGames('black', games);
    expect(sans(own)).toEqual(['e5', 'Nc6', 'd5', 'e6']);
    // 1.c4 was met once: below the reply threshold. 1…c6 lost the vote to 1…e5.
    expect(sans(moves.filter((m) => !m.own))).toEqual(['e4', 'Nf3', 'd4', 'c4']);
    expect(own[0]).toMatchObject({ games: 5, score: 1, verdict: 'sound', line: ['e2e4'] });
  });

  it('leaves out an own move the player chose only once', () => {
    const games = [
      ...times(2, () => game('1. e4 e5 2. Nf3 Nc6 *')),
      game('1. e4 e5 2. Nf3 d6 *'),
      game('1. e4 e5 2. Nf3 Nf6 *'),
    ];
    const { own } = repertoireFromGames('black', games);
    expect(sans(own)).toEqual(['e5', 'Nc6']);
    const once = [
      game('1. e4 e5 2. Nf3 Nc6 *'),
      game('1. e4 e5 2. Nf3 d6 *'),
      game('1. e4 e5 2. Nf3 Nf6 *'),
    ];
    expect(sans(repertoireFromGames('black', once).own)).toEqual(['e5']);
  });

  it('stops where the player has not been often enough', () => {
    const games = [
      ...times(3, () => game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *')),
      ...times(2, () => game('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *')),
    ];
    const { own } = repertoireFromGames('black', games);
    expect(sans(own)).toEqual(['e5', 'Nc6', 'Bc5']);
  });

  it('judges a move by the win points it loses and names the better one', () => {
    const h6 = { 6: { drop: 3.6, best: 'f8c5' } };
    const games = times(4, () => game('1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 *', 0, h6));
    const report = repertoireFromGames('black', games).own.find((r) => r.san === 'h6')!;
    expect(report).toMatchObject({ verdict: 'problem', better: { uci: 'f8c5', san: 'Bc5' } });
    expect(report.drop).toBeCloseTo(3.6);
  });

  it('builds White repertoires from White games', () => {
    const games = times(3, () => game('1. d4 d5 2. Bf4 Nf6 *'));
    expect(sans(repertoireFromGames('white', games).own)).toEqual(['d4', 'Bf4']);
  });
});

describe('verdictOf', () => {
  it('splits sound, playable and problem moves', () => {
    expect(verdictOf(null)).toBe('sound');
    expect(verdictOf(0.4)).toBe('sound');
    expect(verdictOf(2)).toBe('playable');
    expect(verdictOf(5)).toBe('problem');
  });
});

describe('rebuildPreview', () => {
  it('finds a loaded starter that the games contradict', () => {
    const saved = starterMoves(starterById('caro-kann')!, 4);
    const games = times(4, () => game('1. e4 e5 2. Nf3 Nc6 *'));
    const preview = rebuildPreview(saved, repertoireFromGames('black', games));
    expect(preview.conflicts).toHaveLength(1);
    expect(preview.conflicts[0]).toMatchObject({ saved: { san: 'c6' }, played: { san: 'e5' } });
    // Nf3 and Nc6 sit under the replaced 1…c6 branch: they come with the replacement.
    expect(preview.added).toBe(0);
  });

  it('counts moves the games add where nothing conflicts', () => {
    const games = times(3, () => game('1. d4 d5 2. c4 e6 *'));
    const preview = rebuildPreview([], repertoireFromGames('black', games));
    expect(preview).toEqual({ conflicts: [], added: 4 });
  });
});

describe('rebuildChanges', () => {
  it('swaps the contradicted branch and keeps lines the games never reach', () => {
    const saved = starterMoves(starterById('caro-kann')!, 4);
    const games = times(4, () => game('1. e4 e5 2. Nf3 Nc6 *'));
    const { remove, add } = rebuildChanges(saved, repertoireFromGames('black', games));
    expect(sans(remove)).toEqual(['c6']);
    expect(sans(add)).toEqual(['e5', 'Nf3', 'Nc6']);
    expect(add.every((m) => !('line' in m))).toBe(true);
  });

  it('changes nothing when the games agree with the saved repertoire', () => {
    const games = times(3, () => game('1. d4 d5 2. c4 e6 *'));
    const built = repertoireFromGames('black', games);
    expect(rebuildChanges(built.moves, built)).toEqual({ remove: [], add: [] });
  });
});

describe('habit fixes', () => {
  const h6 = { 4: { drop: 5, best: 'f8c5' } };
  const habitGames = times(3, () => game('1. e4 e5 2. Nf3 h6 *', 0, h6));

  it('pairs each problem move with the engine move', () => {
    const fixes = habitFixes(repertoireFromGames('black', habitGames).own);
    expect(fixes).toEqual([
      {
        position: expect.any(String),
        line: ['e2e4', 'e7e5', 'g1f3'],
        habit: { uci: 'h7h6', san: 'h6' },
        fix: { uci: 'f8c5', san: 'Bc5' },
      },
    ]);
  });

  it('follows the games played since the fix was set', () => {
    const [fix] = habitFixes(repertoireFromGames('black', habitGames).own);
    const since = new Date('2026-12-05');
    const on = (day: number, pgn: string) =>
      game(pgn, 1, {}, new Date(`2026-12-${String(day).padStart(2, '0')}`));
    const fixGame = (day: number) => on(day, '1. e4 e5 2. Nf3 Bc5 *');
    const habitGame = (day: number) => on(day, '1. e4 e5 2. Nf3 h6 *');

    expect(fixProgress(fix!, since, habitGames).status).toBe('new');
    expect(fixProgress(fix!, since, [fixGame(6), on(7, '1. d4 d5 *')])).toEqual({
      reached: 1,
      fixPlayed: 1,
      habitPlayed: 0,
      streak: 1,
      status: 'improving',
    });
    expect(fixProgress(fix!, since, [fixGame(8), fixGame(6), fixGame(7)]).status).toBe('fixed');
    expect(
      fixProgress(fix!, since, [fixGame(6), fixGame(7), fixGame(8), habitGame(9)]),
    ).toMatchObject({
      habitPlayed: 1,
      streak: 0,
      status: 'new',
    });
  });
});
