import type { CampProgramRepo, CampProgramRow } from '@sparring/db';
import {
  positionKey,
  reviewCard,
  type CampOpeningView,
  type CampProgramView,
  type ExplorerPosition,
  type CardMove,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { campProgramRoutes, type CampProgramDeps } from './programs.js';

const headers = { authorization: 'Bearer bob-token' };
const id = 'italian-black';
const url = `/camp/programs/${id}`;
const payload = { opening: 'italian', color: 'black' };
const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

const castles = async (fen: string): Promise<ExplorerPosition> => {
  const move = new Chess(fen).moves({ verbose: true })[0]!;
  const count = { white: 100, draws: 0, black: 0 };
  const uci = move.from + move.to;
  return {
    ...count,
    opening: null,
    moves: [{ uci, san: move.san, ...count, averageRating: null, opening: null }],
  };
};

async function setup({
  start = [] as CardMove[],
  online = true,
  rows = [] as CampProgramRow[],
} = {}) {
  let moves = [...start];
  let up = online;
  const find = (program: string) => rows.find((row) => row.program === program);
  const programs: CampProgramRepo = {
    list: async () => rows,
    get: async (_player, program) => find(program) ?? null,
    start: async (_player, program, rating) => {
      if (find(program)) return;
      const none = { understood: false, decided: 0, played: 0, finished: 0 };
      rows.push({ program, rating, lines: null, ...none });
    },
    saveLines: async (_player, program, lines) => {
      const row = find(program);
      if (row) row.lines = lines;
      return !!row;
    },
    review: async () => true,
    understood: async (_player, program) => {
      const row = find(program);
      if (row) row.understood = true;
      return !!row;
    },
    remove: async (_player, program) => {
      const at = rows.findIndex((row) => row.program === program);
      if (at >= 0) rows.splice(at, 1);
      return at >= 0;
    },
  };
  const repertoire: CampProgramDeps['repertoire'] = {
    moves: async (_player, color) => (color === 'black' ? moves : []),
    fixes: async () => [],
    change: async (_player, _color, { remove, add }) => {
      const gone = new Set(remove.map(keyOf));
      moves = moves.filter((move) => !gone.has(keyOf(move)));
      const have = new Set(moves.map(keyOf));
      moves.push(
        ...add.filter((m) => !have.has(keyOf(m))).map((m) => ({ card: null, ...m }) as CardMove),
      );
      return add.length;
    },
  };
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const app = Fastify();
  await app.register(campProgramRoutes, {
    players,
    programs,
    repertoire,
    positions: { openingGames: async () => [] },
    rating: async () => 1250,
    sources: () => ({
      engine: {
        lines: async (fen) => {
          const move = new Chess(fen).moves({ verbose: true })[0]!;
          return [{ moves: [move.from + move.to], score: { cp: 0 } }];
        },
      },
      players: async (fen) => (up ? castles(fen) : Promise.reject(new Error('offline'))),
      masters: null,
      human: null,
    }),
  });
  const view = async () =>
    (await app.inject({ url: '/camp/programs', headers })).json<CampProgramView[]>()[0]!;
  const settled = (state: CampProgramView['state']) =>
    vi.waitFor(async () => {
      const found = await view();
      expect(found.state).toBe(state);
      return found;
    });
  const post = (path: string, body?: object) =>
    app.inject({ method: 'POST', url: path, headers, ...(body && { payload: body }) });
  return { app, view, settled, post, moves: () => moves, connect: () => (up = true) };
}

describe('camp programmes', () => {
  it('builds the lines for the player’s rating, then opens one stage after the other', async () => {
    const { post, settled, moves } = await setup();
    expect((await post('/camp/programs', payload)).statusCode).toBe(202);
    const ready = await settled('ready');
    expect(ready).toMatchObject({ id, rating: 1250 });
    expect(ready.adoption.missing).toBeGreaterThan(0);
    expect(moves()).toEqual([]);
    expect(ready.drill.new).toBe(ready.stages[1]!.total);
    expect(ready.stages.map((s) => s.state).slice(0, 2)).toEqual(['open', 'locked']);
    await post(`${url}/understood`);
    const after = await settled('ready');
    expect(after.stages.map((s) => s.state).slice(0, 3)).toEqual(['done', 'open', 'locked']);
  });

  it('takes the lines into the repertoire only when told, with what is already known', async () => {
    const card = reviewCard(null, 'good', new Date());
    const chess = new Chess();
    const start = ['e4', 'e5', 'Nf3', 'd6'].map((san, i): CardMove => {
      const position = positionKey(chess.fen());
      const move = chess.move(san);
      const own = i % 2 === 1;
      return { position, uci: move.from + move.to, san, own, card: own ? card : null };
    });
    const { post, settled, moves } = await setup({ start });
    await post('/camp/programs', payload);
    const ready = await settled('ready');
    expect(ready.adoption.conflict).toEqual({ program: 'Nc6', repertoire: 'd6', removed: 1 });
    expect(ready.drill.total - ready.drill.new).toBe(1);
    expect(moves()).toEqual(start);

    expect((await post(`${url}/repertoire`)).statusCode).toBe(409);
    expect((await post(`${url}/repertoire`, { replace: true })).statusCode).toBe(204);
    expect(moves().map(keyOf)).not.toContain(keyOf(start.at(-1)!));
    expect(moves().find((move) => move.san === 'e5')?.card).toEqual(card);
    expect((await settled('ready')).adoption).toEqual({ missing: 0, conflict: null });
  });

  it('says when the lines could not be built, and builds them on the next try', async () => {
    const { post, settled, connect } = await setup({ online: false });
    await post('/camp/programs', payload);
    await settled('failed');
    expect((await post(`${url}/repertoire`)).statusCode).toBe(409);
    connect();
    await post('/camp/programs', payload);
    await settled('ready');
  });

  it('takes up again a build a restart cut off', async () => {
    const row = { program: id, rating: 1500, lines: null };
    const none = { understood: false, decided: 0, played: 0, finished: 0 };
    const { settled } = await setup({ rows: [{ ...row, ...none }] });
    expect((await settled('ready')).rating).toBe(1500);
  });

  it('drops a programme', async () => {
    const { app, post, settled, view } = await setup();
    await post('/camp/programs', payload);
    await settled('ready');
    expect((await app.inject({ method: 'DELETE', url, headers })).statusCode).toBe(204);
    expect(await view()).toBeUndefined();
  });

  it('offers every opening from both sides', async () => {
    const { app } = await setup();
    const views = (await app.inject({ url: '/camp/openings', headers })).json<CampOpeningView[]>();
    expect(views).toContainEqual({ opening: 'italian', color: 'black', games: 0, score: null });
    expect(new Set(views.map((v) => v.color))).toEqual(new Set(['white', 'black']));
  });

  it('refuses a stranger, an unknown opening and a programme not started', async () => {
    const { app, post } = await setup();
    expect((await app.inject({ method: 'POST', url: '/camp/programs', payload })).statusCode).toBe(
      401,
    );
    expect((await post('/camp/programs', { ...payload, opening: 'nope' })).statusCode).toBe(400);
    expect((await post('/camp/programs/nope/understood')).statusCode).toBe(404);
    expect((await post(`${url}/understood`)).statusCode).toBe(404);
  });
});
