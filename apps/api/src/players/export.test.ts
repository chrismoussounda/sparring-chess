import type { ExportRepo, PlayerExport } from '@sparring/db';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { exportRoutes } from './export.js';
import { hashToken, memoryPlayerRepo } from './repo.js';

async function setup() {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const asked: string[] = [];
  const repo: ExportRepo = {
    async pgn(playerId) {
      asked.push(playerId);
      return '[Event "a"]\n\n1. e4 1-0\n';
    },
    async json(playerId) {
      asked.push(playerId);
      return {
        format: 'sparring-export',
        version: 1,
        exportedAt: '2026-12-06T00:00:00.000Z',
        player: { id: playerId },
        tables: { games: [] },
      };
    },
  };
  const app = Fastify();
  await app.register(exportRoutes, { repo, players });
  return { app, bob, asked };
}

const owner = { authorization: 'Bearer bob-token' };

describe('GET /players/:username/export', () => {
  it('sends the games as a PGN file', async () => {
    const { app, bob, asked } = await setup();
    const res = await app.inject({ url: '/players/bob/export.pgn', headers: owner });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/x-chess-pgn; charset=utf-8');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="sparring-bob-\d{4}-\d{2}-\d{2}\.pgn"$/,
    );
    expect(res.body).toBe('[Event "a"]\n\n1. e4 1-0\n');
    expect(asked).toEqual([bob.id]);
  });

  it('sends the rest as a JSON file', async () => {
    const { app, bob } = await setup();
    const res = await app.inject({ url: '/players/bob/export.json', headers: owner });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/\.json"$/);
    expect(res.json<PlayerExport>()).toMatchObject({ version: 1, player: { id: bob.id } });
  });

  it('refuses a device that cannot edit the player', async () => {
    const { app, asked } = await setup();
    for (const url of ['/players/bob/export.pgn', '/players/bob/export.json']) {
      expect((await app.inject({ url })).statusCode).toBe(403);
      const other = { authorization: 'Bearer someone-else' };
      expect((await app.inject({ url, headers: other })).statusCode).toBe(403);
    }
    expect(asked).toEqual([]);
  });

  it('answers 404 for an unknown or invalid player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/players/nobody/export.pgn' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/players/a%20b/export.json' })).statusCode).toBe(404);
  });
});
