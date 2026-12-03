import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ENDGAME_SCAN_MAX_FAILURES,
  type EndgameMistakeInsert,
  type EndgameScanGame,
  type EndgameScanPly,
  type EndgameScanStore,
} from '@sparring/db';
import { EnginePool, syzygyOptions } from '@sparring/engine';
import type { TablebaseCategory, TablebasePosition } from '@sparring/shared';
import type { FastifyBaseLogger } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { localTablebase } from '../tablebase/local.js';
import {
  EndgameScanIncomplete,
  requeueIfPending,
  RESCAN_AFTER_FAILURE_MS,
  runEndgameScan,
  scanEvents,
} from './queue.js';
import { judgeEndgameMove, scanEndgames, SCAN_GAMES_PER_JOB } from './scan.js';

const PAWN_RACE = '4k3/6KP/8/8/8/8/7p/8 w - - 0 1';
const OPENING = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function position(
  category: TablebaseCategory,
  moves: [string, TablebaseCategory, number?][],
): TablebasePosition {
  return {
    category,
    dtz: null,
    dtm: null,
    checkmate: false,
    stalemate: false,
    moves: moves.map(([uci, moveCategory, dtm]) => ({
      uci,
      san: uci,
      category: moveCategory,
      dtz: null,
      dtm: dtm ?? null,
      checkmate: false,
      stalemate: false,
    })),
    source: 'lichess',
  };
}

const ply = (overrides: Partial<EndgameScanPly> = {}): EndgameScanPly => ({
  ply: 81,
  fen: PAWN_RACE,
  moveUci: 'g7g8',
  winBefore: 98,
  winAfter: 50,
  ...overrides,
});

function fakeProbe(answers: Record<string, TablebasePosition>) {
  const probed: string[] = [];
  const probe = async (fen: string) => {
    probed.push(fen);
    const answer = answers[fen];
    if (!answer) throw new Error(`no answer for ${fen}`);
    return answer;
  };
  return { probe, probed };
}

const raceWon = position('win', [
  ['h7h8q', 'win', 17],
  ['g7g8', 'draw'],
  ['g7h6', 'loss'],
]);

describe('judgeEndgameMove', () => {
  it('keeps a move that throws a win away, with the fastest win as the answer', async () => {
    const { probe } = fakeProbe({ [PAWN_RACE]: raceWon });
    expect(await judgeEndgameMove(probe, ply())).toEqual({
      ply: 81,
      fen: PAWN_RACE,
      played: 'g7g8',
      best: 'h7h8q',
      before: 'win',
      after: 'draw',
      pieces: 4,
    });
    expect(await judgeEndgameMove(probe, ply({ moveUci: 'g7h6' }))).toMatchObject({
      after: 'loss',
    });
  });

  it('keeps a drawn position lost by the move', async () => {
    const { probe } = fakeProbe({
      [PAWN_RACE]: position('draw', [
        ['g7g8', 'draw'],
        ['g7h6', 'loss'],
      ]),
    });
    expect(await judgeEndgameMove(probe, ply({ moveUci: 'g7h6' }))).toMatchObject({
      before: 'draw',
      after: 'loss',
      best: 'g7g8',
    });
  });

  it('ignores moves that keep the result, lost positions and unknown results', async () => {
    const lost = position('loss', [['g7g8', 'loss']]);
    const unknown = position('win', [['g7g8', 'unknown']]);
    for (const [answer, moveUci] of [
      [raceWon, 'h7h8q'],
      [lost, 'g7g8'],
      [unknown, 'g7g8'],
      [raceWon, 'a1a2'],
    ] as const) {
      const { probe } = fakeProbe({ [PAWN_RACE]: answer });
      expect(await judgeEndgameMove(probe, ply({ moveUci }))).toBeNull();
    }
  });

  it('treats a win the 50-move rule spoils as a draw', async () => {
    const { probe } = fakeProbe({
      [PAWN_RACE]: position('cursed-win', [
        ['h7h8q', 'cursed-win'],
        ['g7h6', 'loss'],
      ]),
    });
    expect(await judgeEndgameMove(probe, ply({ moveUci: 'g7h6' }))).toMatchObject({
      before: 'draw',
      after: 'loss',
    });
  });

  it('judges the position with a fresh 50-move count', async () => {
    const { probe, probed } = fakeProbe({ [PAWN_RACE]: raceWon });
    const late = PAWN_RACE.replace(' 0 1', ' 97 120');
    expect(await judgeEndgameMove(probe, ply({ fen: late }))).toMatchObject({ fen: late });
    expect(probed).toEqual([PAWN_RACE]);
  });

  it('does not probe positions with too many pieces or moves the engine did not mind', async () => {
    const { probe, probed } = fakeProbe({});
    expect(await judgeEndgameMove(probe, ply({ fen: OPENING }))).toBeNull();
    expect(await judgeEndgameMove(probe, ply({ winBefore: 60, winAfter: 56 }))).toBeNull();
    expect(probed).toEqual([]);
  });
});

function fakeStore(games: EndgameScanGame[], plies: Record<string, EndgameScanPly[]>) {
  const saved = new Map<string, EndgameMistakeInsert[]>();
  const failures = new Map<string, number>();
  const failed = (g: EndgameScanGame) => failures.get(g.id) ?? 0;
  const pending = () =>
    games
      .filter((g) => !saved.has(g.id) && failed(g) < ENDGAME_SCAN_MAX_FAILURES)
      .sort((a, b) => failed(a) - failed(b));
  const store: EndgameScanStore = {
    pendingGames: async (_playerId, limit) => pending().slice(0, limit),
    plies: async (game) => plies[game.id] ?? [],
    saveScan: async (game, mistakes) => {
      saved.set(game.id, mistakes);
    },
    failScan: async (game) => {
      failures.set(game.id, failed(game) + 1);
    },
    playersToScan: async () => (pending().length > 0 ? ['p1'] : []),
  };
  return { store, saved, failures };
}

const game = (id: string): EndgameScanGame => ({ id, playerId: 'p1', myColor: 'white' });

describe('scanEndgames', () => {
  it("saves each game's mistakes and marks games without any as scanned", async () => {
    const { store, saved } = fakeStore([game('g1'), game('g2')], {
      g1: [ply({ ply: 1, fen: OPENING, moveUci: 'e2e4' }), ply()],
      g2: [ply({ moveUci: 'h7h8q', winBefore: 98, winAfter: 98 })],
    });
    const { probe, probed } = fakeProbe({ [PAWN_RACE]: raceWon });

    expect(await scanEndgames({ store, probe }, 'p1')).toEqual({
      scanned: 2,
      found: 1,
      failed: 0,
    });
    expect(saved.get('g1')).toMatchObject([{ ply: 81, played: 'g7g8', best: 'h7h8q' }]);
    expect(saved.get('g2')).toEqual([]);
    expect(probed).toEqual([PAWN_RACE]);
  });

  it('stops after a batch of games and queues the rest once the job is gone', async () => {
    const games = Array.from({ length: SCAN_GAMES_PER_JOB + 1 }, (_, i) => game(`g${i}`));
    const { store, saved } = fakeStore(games, {});
    const { probe } = fakeProbe({});
    const enqueue = vi.fn(async () => undefined);

    expect(await scanEndgames({ store, probe }, 'p1')).toMatchObject({
      scanned: SCAN_GAMES_PER_JOB,
    });
    expect(saved.size).toBe(SCAN_GAMES_PER_JOB);
    await requeueIfPending(store, 'p1', enqueue);
    expect(enqueue).toHaveBeenCalledWith('p1', undefined);

    expect(await scanEndgames({ store, probe }, 'p1')).toMatchObject({ scanned: 1 });
    enqueue.mockClear();
    await requeueIfPending(store, 'p1', enqueue);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('queues a game analysed after the job read its batch', async () => {
    const games = [game('g1')];
    const { store } = fakeStore(games, {});
    const { probe } = fakeProbe({});
    const enqueue = vi.fn(async () => undefined);
    const pendingGames = store.pendingGames;
    store.pendingGames = async (playerId, limit) => {
      const batch = await pendingGames(playerId, limit);
      if (games.length === 1) games.push(game('g2'));
      return batch;
    };

    expect(await scanEndgames({ store, probe }, 'p1')).toMatchObject({ scanned: 1 });
    await requeueIfPending(store, 'p1', enqueue);
    expect(enqueue).toHaveBeenCalledWith('p1', undefined);
  });

  it('leaves a game unscanned when the tablebase fails and goes on with older ones', async () => {
    const { store, saved } = fakeStore([game('g1'), game('g2')], {
      g1: [ply()],
      g2: [ply({ moveUci: 'h7h8q', winBefore: 98, winAfter: 98 })],
    });
    const { probe } = fakeProbe({});

    expect(await scanEndgames({ store, probe }, 'p1')).toEqual({
      scanned: 1,
      found: 0,
      failed: 1,
    });
    expect([...saved.keys()]).toEqual(['g2']);
  });
});

describe('runEndgameScan', () => {
  it('fails the job after saving the games that could be scanned, so it is retried', async () => {
    const { store, saved } = fakeStore([game('g1'), game('g2')], { g1: [ply()], g2: [] });
    const { probe } = fakeProbe({});

    const error = await runEndgameScan({ store, probe }, 'p1').catch((err: unknown) => err);
    expect(error).toBeInstanceOf(EndgameScanIncomplete);
    expect((error as EndgameScanIncomplete).result).toMatchObject({ scanned: 1, failed: 1 });
    expect([...saved.keys()]).toEqual(['g2']);

    const answered = fakeProbe({ [PAWN_RACE]: raceWon });
    expect(await runEndgameScan({ store, probe: answered.probe }, 'p1')).toMatchObject({
      scanned: 1,
      found: 1,
      failed: 0,
    });
  });
});

const binary = fileURLToPath(new URL('../../../../.engines/stockfish', import.meta.url));
const tablebases = syzygyOptions(
  fileURLToPath(new URL('../../../../.engines/syzygy', import.meta.url)),
);

describe.skipIf(!existsSync(binary) || !tablebases.SyzygyPath)('with the Syzygy files', () => {
  let pool: EnginePool;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 1, options: { Hash: 16, ...tablebases } });
  });
  afterAll(() => pool.close());

  it('finds the king move that lets the pawn race end in a draw', async () => {
    const probe = async (fen: string) =>
      (await localTablebase(pool, tablebases.SyzygyPath!, 'batch')(fen))!;
    expect(await judgeEndgameMove(probe, ply())).toMatchObject({
      before: 'win',
      after: 'draw',
      best: 'h7h8q',
    });
  });
});

describe('scanEvents', () => {
  const logger = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });

  it('logs through the logger it is given and queues the games still waiting', async () => {
    const { store } = fakeStore([game('g1')], {});
    const enqueue = vi.fn(async () => undefined);
    const log = logger();
    const events = scanEvents(store, enqueue, log as unknown as FastifyBaseLogger);

    events.completed('p1', { scanned: 3, found: 2, failed: 0 });
    expect(log.info).toHaveBeenCalledWith(
      { playerId: 'p1', scanned: 3, found: 2, failed: 0 },
      'endgames scanned',
    );
    await vi.waitFor(() => expect(enqueue).toHaveBeenCalledWith('p1', undefined));

    enqueue.mockClear();
    await events.failed('p1', new Error('probe failed'), false);
    expect(log.warn).toHaveBeenCalledWith(
      { err: expect.any(Error), playerId: 'p1' },
      'the endgame scan failed',
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('queues the games still waiting, later, once a job gave up', async () => {
    const { store } = fakeStore([game('g1')], {});
    const enqueue = vi.fn(async () => undefined);
    const events = scanEvents(store, enqueue, logger() as unknown as FastifyBaseLogger);

    await events.failed('p1', new Error('probe failed'), true);
    expect(enqueue).toHaveBeenCalledWith('p1', RESCAN_AFTER_FAILURE_MS);
  });
});

describe('a game whose probe keeps failing', () => {
  it('goes after the other games and is left alone after a few failed jobs', async () => {
    const games = [
      game('bad'),
      ...Array.from({ length: SCAN_GAMES_PER_JOB }, (_, i) => game(`g${i}`)),
    ];
    const { store, saved, failures } = fakeStore(games, { bad: [ply()] });
    const { probe } = fakeProbe({});

    await expect(runEndgameScan({ store, probe }, 'p1')).rejects.toThrow(EndgameScanIncomplete);
    expect(saved.size).toBe(SCAN_GAMES_PER_JOB - 1);
    expect(failures.size).toBe(0);
    await expect(runEndgameScan({ store, probe }, 'p1', true)).rejects.toThrow(
      EndgameScanIncomplete,
    );
    expect(saved.size).toBe(SCAN_GAMES_PER_JOB);
    expect(failures.get('bad')).toBe(1);

    games.push(game('older'));
    expect(await store.pendingGames('p1', 1)).toEqual([game('older')]);
    for (let i = 1; i < ENDGAME_SCAN_MAX_FAILURES; i += 1) {
      await runEndgameScan({ store, probe }, 'p1', true).catch(() => null);
    }
    expect(saved.has('older')).toBe(true);
    expect(await store.pendingGames('p1', SCAN_GAMES_PER_JOB)).toEqual([]);
    expect(await store.playersToScan()).toEqual([]);
  });
});
