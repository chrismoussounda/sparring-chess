import { MemoryStore } from '@sparring/coach';
import type { PlayerMoveRow, PlayerRow } from '@sparring/db';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { ExplorerDeps } from './routes.js';
import { LichessExplorer } from './lichess.js';

const up = () => Promise.resolve();
const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const lichessBody = { white: 2, draws: 0, black: 1, moves: [], opening: null };

const servers: { close(): Promise<unknown> }[] = [];
afterEach(() => Promise.all(servers.splice(0).map((server) => server.close())));

function app(options: { status?: number; token?: boolean } = {}) {
  const asked: { player: string; position: string; color?: string }[] = [];
  const rows: PlayerMoveRow[] = [
    { uci: 'e2e4', san: 'e4', white: 3, draws: 1, black: 2, lastPlayedAt: new Date() },
    { uci: 'd2d4', san: 'd4', white: 1, draws: 0, black: 0, lastPlayedAt: new Date() },
  ];
  const deps: ExplorerDeps = {
    lichess:
      options.token === false
        ? null
        : new LichessExplorer({
            token: 'secret',
            cache: new MemoryStore(),
            fetch: (async () =>
              new Response(JSON.stringify(lichessBody), {
                status: options.status ?? 200,
              })) as typeof fetch,
          }),
    positions: {
      playerMoves: async (player, position, color) => {
        asked.push({ player, position, ...(color && { color }) });
        return rows;
      },
    },
    players: {
      findByUsername: async (username) => (username === 'bob' ? ({ id: 'p1' } as PlayerRow) : null),
    },
  };
  return buildApp({
    webOrigin: 'http://localhost:5173',
    version: 'test',
    checks: { database: up, redis: up, engine: up },
    engine: null,
    explorer: deps,
  }).then((server) => {
    servers.push(server);
    return { server, asked };
  });
}

describe('GET /explorer/*', () => {
  it('answers the Lichess and masters positions', async () => {
    const { server } = await app();
    for (const db of ['lichess', 'masters']) {
      const response = await server.inject({ url: `/explorer/${db}`, query: { fen: start } });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(lichessBody);
    }
  });

  it('refuses a bad query and says when Lichess is missing or failing', async () => {
    const bad = await (await app()).server.inject({ url: '/explorer/lichess?fen=x' });
    expect(bad.statusCode).toBe(400);
    const missing = await (
      await app({ token: false })
    ).server.inject({
      url: '/explorer/masters',
      query: { fen: start },
    });
    expect(missing.statusCode).toBe(503);
    const failing = await (
      await app({ status: 500 })
    ).server.inject({
      url: '/explorer/masters',
      query: { fen: start },
    });
    expect(failing.statusCode).toBe(502);
  });

  it("sums the player's own games from a position", async () => {
    const { server, asked } = await app({ token: false });
    const response = await server.inject({
      url: '/explorer/player',
      query: { fen: start, player: 'bob', color: 'white' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      white: 4,
      draws: 1,
      black: 2,
      moves: [{ uci: 'e2e4', san: 'e4', white: 3, draws: 1, black: 2, averageRating: null }, {}],
    });
    expect(asked).toEqual([
      {
        player: 'p1',
        position: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
        color: 'white',
      },
    ]);
    const unknown = await server.inject({
      url: '/explorer/player',
      query: { fen: start, player: 'eve' },
    });
    expect(unknown.statusCode).toBe(404);
  });
});
