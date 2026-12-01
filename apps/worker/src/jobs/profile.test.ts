import type { ProfileGame, ProfileMistake } from '@sparring/db';
import { describe, expect, it } from 'vitest';
import { buildProfile, outcomeOf } from './profile.js';

function game(id: string, over: Partial<ProfileGame> = {}): ProfileGame {
  return {
    id,
    result: '1-0',
    myColor: 'white',
    timeClass: 'rapid',
    openingEco: 'C50',
    openingName: 'Italian Game',
    whiteAccuracy: 80,
    blackAccuracy: 70,
    playedAt: new Date('2026-11-01'),
    ...over,
  };
}

function mistake(gameId: string, over: Partial<ProfileMistake> = {}): ProfileMistake {
  return {
    gameId,
    classification: 'blunder',
    drop: 20,
    phase: 'middlegame',
    timeTrouble: false,
    missedMotifs: [],
    allowedMotifs: ['fork', 'quietMove', 'advantage'],
    familyId: 'fork|middlegame|abc',
    ...over,
  };
}

const NOW = new Date('2026-12-01T00:00:00Z');

describe('outcomeOf', () => {
  it('reads the result from the player’s side', () => {
    expect(outcomeOf({ result: '1-0', myColor: 'white' })).toBe('win');
    expect(outcomeOf({ result: '1-0', myColor: 'black' })).toBe('loss');
    expect(outcomeOf({ result: '0-1', myColor: 'black' })).toBe('win');
    expect(outcomeOf({ result: '1/2-1/2', myColor: 'white' })).toBe('draw');
  });
});

describe('buildProfile', () => {
  const games = [
    game('w1'),
    game('w2', { result: '1/2-1/2', whiteAccuracy: 60 }),
    game('w3', { result: '0-1', whiteAccuracy: null, timeClass: 'blitz' }),
    game('b1', {
      myColor: 'black',
      result: '1-0',
      openingName: 'Sicilian Defense',
      openingEco: 'B20',
    }),
    game('b2', {
      myColor: 'black',
      result: '1-0',
      openingName: 'Sicilian Defense',
      openingEco: 'B20',
    }),
  ];
  const mistakes = [
    mistake('w3', {
      phase: 'endgame',
      drop: 40,
      familyId: 'pin|endgame|x',
      allowedMotifs: ['pin'],
    }),
    mistake('w3', { drop: 15 }),
    mistake('b1', {
      phase: 'opening',
      missedMotifs: ['fork'],
      allowedMotifs: [],
      familyId: 'fork|opening|b',
      timeTrouble: true,
    }),
    mistake('b2', { classification: 'mistake', drop: 12 }),
    mistake('w1', { classification: 'missed-win', drop: 30, familyId: 'fork|middlegame|zzz' }),
  ];
  const notes = [
    { gameId: 'w1', position: 'won' },
    { gameId: 'b1', position: 'lost' },
    { gameId: 'b2', position: 'lost' },
    { gameId: 'gone', position: 'won' },
  ];
  const profile = buildProfile({ games, mistakes, notes }, NOW);

  it('sums results, accuracy and errors per game', () => {
    expect(profile).toMatchObject({
      version: 1,
      builtAt: NOW.toISOString(),
      results: { games: 5, wins: 1, draws: 1, losses: 3 },
      perGame: { mistakes: 0.2, blunders: 0.6, missedWins: 0.2, notes: 0.6 },
      notes: { won: 1, lost: 2 },
    });
    expect(profile.accuracy).toBeCloseTo((80 + 60 + 70 + 70) / 4);
  });

  it('scores openings per color and results per time class', () => {
    expect(profile.openings).toEqual([
      expect.objectContaining({
        name: 'Italian Game',
        color: 'white',
        games: 3,
        score: 0.5,
        accuracy: 70,
      }),
      expect.objectContaining({ name: 'Sicilian Defense', eco: 'B20', color: 'black', score: 0 }),
    ]);
    expect(profile.timeClasses).toEqual([
      expect.objectContaining({ timeClass: 'rapid', games: 4, wins: 1, losses: 2 }),
      expect.objectContaining({ timeClass: 'blitz', games: 1, losses: 1, accuracy: null }),
    ]);
  });

  it('places each loss in the phase of its biggest drop', () => {
    expect(profile.lossesByPhase).toEqual({ opening: 1, middlegame: 1, endgame: 1, none: 0 });
    expect(profile.mistakesByPhase).toEqual({ opening: 1, middlegame: 3, endgame: 1 });
    expect(profile.timeTrouble).toEqual({ mistakes: 1, share: 0.2 });
  });

  it('counts tactical motifs only and keeps families seen in two games', () => {
    expect(profile.allowedMotifs).toEqual([
      { motif: 'fork', count: 3 },
      { motif: 'pin', count: 1 },
    ]);
    expect(profile.missedMotifs).toEqual([{ motif: 'fork', count: 1 }]);
    expect(profile.families).toEqual([
      { familyId: 'fork|middlegame|abc', motif: 'fork', phase: 'middlegame', count: 2, games: 2 },
    ]);
  });

  it('ranks repeated weaknesses by win percentage lost per game', () => {
    expect(profile.weaknesses).toEqual([
      { kind: 'allowed', key: 'fork', count: 3, cost: (15 + 12 + 30) / 5 },
      { kind: 'family', key: 'fork|middlegame|abc', count: 2, cost: (15 + 12) / 5 },
    ]);
  });

  it('counts an endgame once per mistake, not as a missed or allowed idea', () => {
    const rook = (gameId: string) =>
      mistake(gameId, {
        phase: 'endgame',
        missedMotifs: ['rookEndgame', 'advantage'],
        allowedMotifs: ['rookEndgame', 'crushing'],
        familyId: `other|endgame|${gameId}`,
      });
    const { weaknesses } = buildProfile({ games, mistakes: [rook('w1'), rook('w2')] }, NOW);
    expect(weaknesses).toEqual([{ kind: 'endgame', key: 'rookEndgame', count: 2, cost: 40 / 5 }]);
  });

  it('flags an opening only after enough games in it', () => {
    const three = [...games, game('b3', { myColor: 'black', openingName: 'Sicilian Defense' })];
    const twice = [
      ...mistakes,
      mistake('b2', { phase: 'opening', allowedMotifs: [], familyId: 'other|opening|q' }),
    ];
    expect(buildProfile({ games: three, mistakes: twice }, NOW).weaknesses).toContainEqual(
      expect.objectContaining({ kind: 'opening', key: 'black|Sicilian Defense', count: 2 }),
    );
    expect(buildProfile({ games, mistakes: twice }, NOW).weaknesses).not.toContainEqual(
      expect.objectContaining({ kind: 'opening' }),
    );
  });

  it('handles a player with no analysed games', () => {
    expect(buildProfile({ games: [], mistakes: [] }, NOW)).toMatchObject({
      results: { games: 0 },
      accuracy: null,
      perGame: { mistakes: 0, blunders: 0, missedWins: 0 },
      weaknesses: [],
    });
  });
});
