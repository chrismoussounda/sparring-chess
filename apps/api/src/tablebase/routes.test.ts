import type { TablebasePosition } from '@sparring/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { LichessError } from '../lichess/queue.js';

const up = () => Promise.resolve();
const ROOK_ENDING = '8/8/8/4k3/8/8/2R5/4K3 w - - 3 40';
const won: TablebasePosition = {
  category: 'win',
  dtz: 20,
  dtm: 31,
  checkmate: false,
  stalemate: false,
  moves: [],
  source: 'lichess',
};

const servers: { close(): Promise<unknown> }[] = [];
afterEach(() => Promise.all(servers.splice(0).map((server) => server.close())));

async function app(probe: (fen: string) => Promise<TablebasePosition>) {
  const asked: string[] = [];
  const server = await buildApp({
    webOrigin: 'http://localhost:5173',
    version: 'test',
    checks: { database: up, redis: up, engine: up },
    engine: null,
    tablebase: {
      tablebase: {
        probe: (fen) => {
          asked.push(fen);
          return probe(fen);
        },
      },
    },
  });
  servers.push(server);
  return { server, asked };
}

describe('GET /tablebase', () => {
  it('answers the position', async () => {
    const { server, asked } = await app(async () => won);
    const response = await server.inject({ url: '/tablebase', query: { fen: ROOK_ENDING } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(won);
    expect(asked).toEqual([ROOK_ENDING]);
  });

  it('refuses a bad FEN or a position with more than seven pieces', async () => {
    const { server, asked } = await app(async () => won);
    const bad = await server.inject({ url: '/tablebase', query: { fen: 'x' } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toEqual({ error: 'invalid FEN' });
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const crowded = await server.inject({ url: '/tablebase', query: { fen: start } });
    expect(crowded.statusCode).toBe(400);
    expect(crowded.json()).toEqual({ error: 'too many pieces' });
    expect((await server.inject({ url: '/tablebase' })).statusCode).toBe(400);
    expect(asked).toEqual([]);
  });

  it('passes on the status of a Lichess failure', async () => {
    const { server } = await app(async () => {
      throw new LichessError('the Lichess tablebase is rate limiting us', 503);
    });
    const response = await server.inject({ url: '/tablebase', query: { fen: ROOK_ENDING } });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: 'the Lichess tablebase is rate limiting us' });
  });
});
