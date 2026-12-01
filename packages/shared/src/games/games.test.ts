import { describe, expect, it } from 'vitest';
import { parsePgn, splitPgn, timeClassOf } from './record.js';
import { chesscomOpeningName, fromChesscom, fromLichess, fromPgn } from './sources.js';

const CHESSCOM_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[White "Alice"]
[Black "bob42"]
[Result "0-1"]
[ECO "C50"]
[ECOUrl "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense...4.d3"]
[WhiteElo "1200"]
[BlackElo "1185"]
[TimeControl "600"]

1. e4 {[%clk 0:10:00]} 1... e5 {[%clk 0:09:58.5]} 2. Nf3 {[%clk 0:09:55]} 2... Nc6 {[%clk 0:09:50]} 3. Bc4 {[%clk 0:09:40]} 3... Nf6 {[%clk 0:09:31.2]} 0-1`;

const chesscomGame = {
  url: 'https://www.chess.com/game/live/1',
  pgn: CHESSCOM_PGN,
  time_control: '600',
  time_class: 'rapid',
  end_time: 1_793_475_560,
  rules: 'chess',
  white: { username: 'Alice', rating: 1200, result: 'resigned' },
  black: { username: 'bob42', rating: 1185, result: 'win' },
  eco: 'https://www.chess.com/openings/Italian-Game-Two-Knights-Defense...4.d3',
};

const LICHESS_PGN = `[Event "Rated blitz game"]
[Site "https://lichess.org/abcd1234"]
[UTCDate "2026.11.25"]
[UTCTime "19:54:01"]
[White "Bob42"]
[Black "carol"]
[Result "1/2-1/2"]
[TimeControl "180+2"]

1. d4 { [%clk 0:03:00] } 1... d5 { [%clk 0:03:00] } 1/2-1/2`;

const lichessGame = {
  id: 'abcd1234',
  variant: 'standard',
  speed: 'blitz',
  lastMoveAt: 1_795_636_732_233,
  pgn: LICHESS_PGN,
  players: {
    white: { user: { name: 'Bob42' }, rating: 1500 },
    black: { user: { name: 'carol' }, rating: 1490 },
  },
  opening: { eco: 'D00', name: "Queen's Pawn Game" },
};

describe('parsePgn', () => {
  it('reads moves as UCI and clocks in milliseconds', () => {
    const parsed = parsePgn(CHESSCOM_PGN)!;
    expect(parsed.moves).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']);
    expect(parsed.clocksMs).toEqual([600000, 598500, 595000, 590000, 580000, 571200]);
  });

  it('drops clocks unless every move has one', () => {
    const parsed = parsePgn('1. e4 {[%clk 0:01:00]} 1... e5 {[%clk 0:01:00]} *')!;
    expect(parsed.clocksMs).toEqual([60000, 60000]);
    expect(parsePgn('1. e4 {[%clk 0:01:00]} 1... e5 2. Nf3 *')!.clocksMs).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('rejects text that is not a game', () => {
    expect(parsePgn('hello')).toBeNull();
    expect(parsePgn('1. e4 e4 *')).toBeNull();
  });
});

describe('splitPgn', () => {
  it('splits a file with several games', () => {
    const games = splitPgn(`${CHESSCOM_PGN}\r\n\r\n${LICHESS_PGN}\n\n`);
    expect(games).toHaveLength(2);
    expect(games[1]).toMatch(/^\[Event "Rated blitz game"\]/);
  });
});

describe('timeClassOf', () => {
  it('uses base time plus 40 increments', () => {
    expect(timeClassOf('60')).toBe('bullet');
    expect(timeClassOf('120+1')).toBe('bullet');
    expect(timeClassOf('180+2')).toBe('blitz');
    expect(timeClassOf('600')).toBe('rapid');
    expect(timeClassOf('1800')).toBe('classical');
    expect(timeClassOf('1/86400')).toBe('daily');
    expect(timeClassOf('-')).toBeNull();
  });
});

describe('fromChesscom', () => {
  it('maps a game from the player side', () => {
    const record = fromChesscom(chesscomGame, 'BOB42')!;
    expect(record).toMatchObject({
      source: 'chesscom',
      externalId: 'https://www.chess.com/game/live/1',
      myColor: 'black',
      result: '0-1',
      whiteRating: 1200,
      timeClass: 'rapid',
      openingEco: 'C50',
      openingName: 'Italian Game Two Knights Defense',
    });
    expect(record.playedAt.toISOString()).toBe('2026-10-31T19:39:20.000Z');
    expect(record.moves).toHaveLength(6);
  });

  it('skips variants and games of other players', () => {
    expect(fromChesscom({ ...chesscomGame, rules: 'chess960' }, 'bob42')).toBeNull();
    expect(fromChesscom(chesscomGame, 'dave')).toBeNull();
  });

  it('names openings from the URL', () => {
    expect(
      chesscomOpeningName(
        'https://www.chess.com/openings/Sicilian-Defense-Canal-Attack-10.h3-Bh5-11.g4',
      ),
    ).toBe('Sicilian Defense Canal Attack');
    expect(
      chesscomOpeningName(
        'https://www.chess.com/openings/Four-Knights-Game-Spanish-Variation-4...d6-5.d4',
      ),
    ).toBe('Four Knights Game Spanish Variation');
    expect(chesscomOpeningName(undefined)).toBeNull();
  });
});

describe('fromLichess', () => {
  it('maps a game and its opening', () => {
    expect(fromLichess(lichessGame, 'bob42')).toMatchObject({
      source: 'lichess',
      externalId: 'abcd1234',
      myColor: 'white',
      result: '1/2-1/2',
      timeClass: 'blitz',
      openingName: "Queen's Pawn Game",
      clocksMs: [180000, 180000],
    });
    expect(fromLichess({ ...lichessGame, variant: 'chess960' }, 'bob42')).toBeNull();
  });
});

describe('fromPgn', () => {
  it('finds the player by name or takes the given color', () => {
    expect(fromPgn(LICHESS_PGN, { externalId: 'x', username: 'carol' })).toMatchObject({
      myColor: 'black',
      playedAt: new Date('2026-11-25T19:54:01Z'),
    });
    expect(fromPgn(LICHESS_PGN, { externalId: 'x', username: 'zed' })).toBeNull();
    expect(
      fromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', {
        externalId: 'x',
        username: 'zed',
        color: 'white',
      }),
    ).toMatchObject({ white: 'White', black: 'Black', myColor: 'white', result: '1-0' });
  });
});
