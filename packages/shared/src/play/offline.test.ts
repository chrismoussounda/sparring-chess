import { describe, expect, it } from 'vitest';
import { START_FEN } from '../chess/index.js';
import { parsePgn } from '../games/pgn.js';
import {
  appGameRecord,
  offlineGameEnd,
  offlineGameRecord,
  offlineGameSchema,
  type OfflineGame,
} from './offline.js';

const game = (over: Partial<OfflineGame>): OfflineGame => ({
  id: '0b6c2f0e-4f7d-4f0e-9d0c-3f0f3b1f2a10',
  color: 'white',
  rating: 1200,
  timeControl: { initialMs: 300_000, incrementMs: 3_000 },
  startFen: START_FEN,
  setupPlies: 0,
  moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'],
  over: { result: '1-0', reason: 'checkmate' },
  startedAt: '2026-12-04T10:00:00.000Z',
  endedAt: '2026-12-04T10:03:00.000Z',
  ...over,
});

describe('offlineGameEnd', () => {
  it('accepts a mate that is on the board', () => {
    expect(offlineGameEnd(game({}))).not.toBeNull();
  });

  it('refuses illegal moves and ends that do not fit the position', () => {
    expect(offlineGameEnd(game({ moves: ['e2e5'] }))).toBeNull();
    expect(offlineGameEnd(game({ over: { result: '0-1', reason: 'checkmate' } }))).toBeNull();
    expect(offlineGameEnd(game({ moves: ['e2e4'] }))).toBeNull();
    expect(offlineGameEnd(game({ setupPlies: 9 }))).toBeNull();
  });

  it('takes a resignation or agreed draw in a live position', () => {
    const moves = ['e2e4', 'e7e5'];
    expect(
      offlineGameEnd(game({ moves, over: { result: '0-1', reason: 'resign' } })),
    ).not.toBeNull();
    expect(
      offlineGameEnd(game({ moves, over: { result: '1/2-1/2', reason: 'agreement' } })),
    ).not.toBeNull();
    expect(
      offlineGameEnd(game({ moves, over: { result: '1/2-1/2', reason: 'resign' } })),
    ).toBeNull();
  });

  it('lets only the side to move lose on time', () => {
    const moves = ['e2e4', 'e7e5'];
    expect(
      offlineGameEnd(game({ moves, over: { result: '0-1', reason: 'timeout' } })),
    ).not.toBeNull();
    expect(offlineGameEnd(game({ moves, over: { result: '1-0', reason: 'timeout' } }))).toBeNull();
  });
});

describe('offlineGameRecord', () => {
  it('stores the game as the player’s own, against the bot at its rating', () => {
    const record = offlineGameRecord(
      game({ color: 'black', over: { result: '1-0', reason: 'checkmate' } }),
      'me',
    );
    expect(record).toMatchObject({
      source: 'app',
      white: 'Sparring',
      black: 'me',
      whiteRating: 1200,
      blackRating: null,
      myColor: 'black',
      timeControl: '300+3',
      timeClass: 'blitz',
      result: '1-0',
    });
    expect(record?.playedAt.toISOString()).toBe('2026-12-04T10:00:00.000Z');
    expect(parsePgn(record!.pgn)?.moves).toEqual(game({}).moves);
  });

  it('keeps a set-up start position in the PGN', () => {
    const startFen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    const record = offlineGameRecord(
      game({ startFen, moves: ['e2e4'], over: { result: '0-1', reason: 'resign' } }),
      'me',
    );
    expect(parsePgn(record!.pgn)?.startFen).toBe(startFen);
  });

  it('is refused by the schema without an id', () => {
    expect(offlineGameSchema.safeParse({ ...game({}), id: 'x' }).success).toBe(false);
  });
});

describe('appGameRecord', () => {
  const live = {
    id: '0b6c2f0e-4f7d-4f0e-9d0c-3f0f3b1f2a11',
    color: 'white' as const,
    rating: 1500,
    timeControl: { initialMs: 180_000, incrementMs: 2_000 },
    startFen: START_FEN,
    moves: ['e2e4', 'e7e5', 'g1f3'],
    clocksMs: [180_000, 180_000, 3_723_400],
    over: { result: '0-1' as const, reason: 'resign' as const },
    startedAt: new Date('2026-12-06T09:00:00.000Z'),
    event: 'Sparring game',
  };

  it('writes every clock into the PGN so the analysis reads them back', () => {
    const record = appGameRecord(live, 'me');
    expect(record.pgn).toContain('[Event "Sparring game"]');
    expect(record.pgn).toContain('[%clk 1:02:03.4]');
    expect(parsePgn(record.pgn)?.clocksMs).toEqual(live.clocksMs);
    expect(record).toMatchObject({ white: 'me', black: 'Sparring', blackRating: 1500 });
  });

  it('leaves the clocks out when a move has none', () => {
    const record = appGameRecord({ ...live, clocksMs: [null, 180_000, 180_000] }, 'me');
    expect(record.pgn).not.toContain('%clk');
    expect(record.clocksMs).toEqual([null, null, null]);
  });
});
