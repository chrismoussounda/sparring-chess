import { existsSync, mkdtempSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryStore } from '@sparring/coach';
import { EnginePool, syzygyOptions } from '@sparring/engine';
import type { TablebasePosition } from '@sparring/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LichessError } from '../lichess/queue.js';
import { localTablebase, localThenLichess } from './local.js';
import { parseLichessTablebase, Tablebase } from './tablebase.js';

const PAWN_RACE = '4k3/6KP/8/8/8/8/7p/8 w - - 0 1';
const ROOK_ENDING = '8/8/8/4k3/8/8/2R5/4K3 w - - 3 40';

const answer = {
  checkmate: false,
  stalemate: false,
  dtz: 1,
  precise_dtz: 1,
  dtm: 17,
  category: 'win',
  moves: [
    { uci: 'h7h8q', san: 'h8=Q+', category: 'loss', dtz: -2, dtm: -16, checkmate: false },
    { uci: 'g7g8', san: 'Kg8', category: 'draw', dtz: 0, dtm: 0, checkmate: false },
    { uci: 'g7h6', san: 'Kh6', category: 'blessed-loss', dtz: null, dtm: null },
  ],
};

function fakeLichess(statuses: number[] = []) {
  const urls: URL[] = [];
  const fetch = (async (input: URL) => {
    urls.push(new URL(input));
    const status = statuses.shift() ?? 200;
    return new Response(status === 200 ? JSON.stringify(answer) : 'down', { status });
  }) as typeof globalThis.fetch;
  return { fetch, urls };
}

const localAnswer: TablebasePosition = {
  category: 'win',
  dtz: null,
  dtm: null,
  checkmate: false,
  stalemate: false,
  moves: [],
  source: 'local',
};

describe('parseLichessTablebase', () => {
  it('gives each move its result for the side that plays it', () => {
    const position = parseLichessTablebase(answer);
    expect(position.category).toBe('win');
    expect(position.dtm).toBe(17);
    expect(position.moves.map((m) => [m.uci, m.category, m.dtz, m.dtm])).toEqual([
      ['h7h8q', 'win', 2, 16],
      ['g7g8', 'draw', -0, -0],
      ['g7h6', 'cursed-win', null, null],
    ]);
  });

  it('reads a result the rounded distances leave in doubt as a maybe', () => {
    const position = parseLichessTablebase({
      ...answer,
      category: 'syzygy-win',
      moves: [{ ...answer.moves[0], category: 'syzygy-loss' }],
    });
    expect(position.category).toBe('maybe-win');
    expect(position.moves[0]?.category).toBe('maybe-win');
  });

  it('rejects an answer of another shape', () => {
    expect(() => parseLichessTablebase({ category: 'nonsense' })).toThrow(LichessError);
  });
});

describe('Tablebase', () => {
  it('asks Lichess without move counters and answers repeats from the cache', async () => {
    const fake = fakeLichess();
    const tablebase = new Tablebase({ cache: new MemoryStore(), fetch: fake.fetch });
    await tablebase.probe(PAWN_RACE);
    const again = await tablebase.probe(PAWN_RACE.replace('0 1', '12 60'));
    expect(again.moves[0]?.uci).toBe('h7h8q');
    expect(fake.urls).toHaveLength(1);
    expect(fake.urls[0]?.pathname).toBe('/standard');
    expect(fake.urls[0]?.searchParams.get('fen')).toBe(PAWN_RACE);
  });

  it('falls back on the local files up to five pieces when Lichess fails', async () => {
    const fake = fakeLichess([500, 500]);
    const asked: string[] = [];
    const tablebase = new Tablebase({
      cache: new MemoryStore(),
      fetch: fake.fetch,
      local: async (fen) => {
        asked.push(fen);
        return localAnswer;
      },
    });
    await expect(tablebase.probe(ROOK_ENDING)).resolves.toBe(localAnswer);
    expect(asked).toEqual(['8/8/8/4k3/8/8/2R5/4K3 w - - 0 1']);

    const sixPieces = '8/8/2p5/4k3/8/3P4/2R5/4K1n1 w - - 0 1';
    await expect(tablebase.probe(sixPieces)).rejects.toThrow('the Lichess tablebase answered 500');
  });

  it('reports the Lichess failure when there is no local answer', async () => {
    const tablebase = new Tablebase({ cache: new MemoryStore(), fetch: fakeLichess([502]).fetch });
    await expect(tablebase.probe(ROOK_ENDING)).rejects.toThrow(LichessError);
  });

  it('reports the Lichess failure when the local engine fails too', async () => {
    const tablebase = new Tablebase({
      cache: new MemoryStore(),
      fetch: fakeLichess([502]).fetch,
      local: async () => {
        throw new Error('the engine pool is closed');
      },
    });
    const error = await tablebase.probe(ROOK_ENDING).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(LichessError);
    expect((error as LichessError).status).toBe(502);
  });
});

const binary = fileURLToPath(new URL('../../../../.engines/stockfish', import.meta.url));
const tablebases = syzygyOptions(
  fileURLToPath(new URL('../../../../.engines/syzygy', import.meta.url)),
);

describe('localThenLichess', () => {
  const lichessAnswer = { ...localAnswer, source: 'lichess' as const };
  const lichess = async () => lichessAnswer;

  it('answers from the local files up to five pieces', async () => {
    const probe = localThenLichess(async () => localAnswer, lichess);
    await expect(probe(ROOK_ENDING)).resolves.toBe(localAnswer);
  });

  it('asks Lichess when the local files have no answer or the engine fails', async () => {
    await expect(localThenLichess(async () => null, lichess)(ROOK_ENDING)).resolves.toBe(
      lichessAnswer,
    );
    const broken = localThenLichess(() => Promise.reject(new Error('engine crashed')), lichess);
    await expect(broken(ROOK_ENDING)).resolves.toBe(lichessAnswer);
    await expect(localThenLichess(null, lichess)(ROOK_ENDING)).resolves.toBe(lichessAnswer);
  });

  it('leaves six or seven pieces to Lichess', async () => {
    let asked = false;
    const probe = localThenLichess(async () => {
      asked = true;
      return localAnswer;
    }, lichess);
    await expect(probe('8/8/8/4k3/8/2p5/2RP1P2/4K3 w - - 0 1')).resolves.toBe(lichessAnswer);
    expect(asked).toBe(false);
  });
});

describe.skipIf(!existsSync(binary) || !tablebases.SyzygyPath)('localTablebase', () => {
  let pool: EnginePool;
  let local: ReturnType<typeof localTablebase>;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 1, options: { Hash: 16, ...tablebases } });
    local = localTablebase(pool, tablebases.SyzygyPath!);
  });
  afterAll(() => pool.close());

  it('gives each move its tablebase result', async () => {
    const position = await local(PAWN_RACE);
    expect(position?.category).toBe('win');
    const result = (uci: string) => position?.moves.find((m) => m.uci === uci)?.category;
    expect(result('h7h8q')).toBe('win');
    expect(result('g7g8')).toBe('draw');
    expect(position?.moves).toHaveLength(9);
  });

  it('tells a win spoiled by the 50-move rule from a plain draw', async () => {
    const position = await local('5N2/8/8/8/4p2k/2K1N3/8/8 w - - 0 1');
    expect(position?.category).toBe('cursed-win');
    const result = (uci: string) => position?.moves.find((m) => m.uci === uci)?.category;
    expect(result('f8g6')).toBe('cursed-win');
    expect(result('e3c2')).toBe('draw');
    const defence = await local('5N2/8/8/8/4p2k/2K5/2N5/8 b - - 1 1');
    const reply = (uci: string) => defence?.moves.find((m) => m.uci === uci)?.category;
    expect(reply('e4e3')).toBe('draw');
    expect(reply('h4h3')).toBe('blessed-loss');
  });

  it('knows a mated king has lost', async () => {
    const mated = await local('4k2R/8/4K3/8/8/8/8/8 b - - 0 1');
    expect(mated).toMatchObject({ category: 'loss', checkmate: true, moves: [] });
  });

  // Stockfish searches such roots normally, so its scores are not tablebase results.
  it('has no answer without a table for the material or with castling rights', async () => {
    const partial = mkdtempSync(join(tmpdir(), 'syzygy-'));
    for (const name of readdirSync(tablebases.SyzygyPath!)) {
      const pieces = name.split('.')[0]!.length - 1;
      if (pieces <= 4) {
        symlinkSync(join(tablebases.SyzygyPath!, name), join(partial, name));
      }
    }
    const fiveMissing = localTablebase(pool, partial);
    await expect(fiveMissing('3rk3/8/8/8/8/8/1Q6/4K2R w - - 0 1')).resolves.toBeNull();
    await expect(fiveMissing('8/8/8/4k3/8/8/2R5/4K3 w - - 0 1')).resolves.not.toBeNull();
    await expect(local('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')).resolves.toBeNull();
  });
});
