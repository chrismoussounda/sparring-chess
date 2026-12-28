import type { CampProgramRepo, CampProgramRow, ThrownWinRow } from '@sparring/db';
import {
  START_FEN,
  positionKey,
  replay,
  reviewCard,
  type CampDecideAnswer,
  type CampDecision,
  type CampGame,
  type CampOpeningView,
  type CampProgramView,
  type ExplorerPosition,
  type CardMove,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { winKey } from './games.js';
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

/** The first legal move is the best one, and each next one loses a pawn more. */
const engine: CampProgramDeps['live'] = {
  lines: async (fen, count) =>
    new Chess(fen)
      .moves({ verbose: true })
      .slice(0, count)
      .map((move, i) => ({
        moves: [move.from + move.to + (move.promotion ?? '')],
        score: { cp: -100 * i },
      })),
};

const level: CampProgramDeps['live'] = {
  lines: async (fen, count) =>
    (await engine.lines(fen, count)).map((line) => ({ ...line, score: { cp: 0 } })),
};

const unbuilt = (more: Partial<CampProgramRow> = {}): CampProgramRow => ({
  ...{ program: id, rating: 1500, lines: null, understood: false, reached: 0, attempts: [] },
  startedAt: new Date('2026-12-01T00:00:00Z'),
  ...more,
});

async function setup({
  start = [] as CardMove[],
  online = true,
  rows = [] as CampProgramRow[],
  wins = [] as ThrownWinRow[],
  live = engine,
  /** What each build waits for, in the order they start. */
  gates = [] as Promise<void>[],
} = {}) {
  let moves = [...start];
  let up = online;
  const find = (program: string) => rows.find((row) => row.program === program);
  const programs: CampProgramRepo = {
    list: async () => rows,
    get: async (_player, program) => find(program) ?? null,
    start: async (_player, program, rating, at) => {
      if (find(program)) return;
      rows.push(unbuilt({ program, rating, startedAt: at }));
    },
    saveLines: async (_player, program, lines, { startedAt }) => {
      const row = find(program);
      if (!row || row.lines || row.startedAt !== startedAt) return false;
      row.lines = lines;
      return true;
    },
    reach: async (_player, program, stages) => {
      const row = find(program);
      if (row) row.reached = Math.max(row.reached, stages);
    },
    review: async () => true,
    understood: async (_player, program) => {
      const row = find(program);
      if (row) row.understood = true;
      return !!row;
    },
    attempt: async (_player, program, { stage, key, success }) => {
      find(program)?.attempts.push({ stage, key, success });
    },
    thrownWins: async () => wins,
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
    live,
    sources: () => {
      const gate = gates.shift();
      return {
        engine: live,
        players: async (fen) => {
          await gate;
          return up ? castles(fen) : Promise.reject(new Error('offline'));
        },
        masters: null,
        human: null,
      };
    },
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
  return { app, programs, view, settled, post, moves: () => moves, connect: () => (up = true) };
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
    expect((await settled('ready')).adoption).toEqual({
      ...{ missing: 0, trained: 0, conflict: null },
    });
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
    const { settled } = await setup({ rows: [unbuilt()] });
    expect((await settled('ready')).rating).toBe(1500);
  });

  it('leaves out the lines of a programme stopped and started again meanwhile', async () => {
    const open: (() => void)[] = [];
    const gates = [0, 1].map(() => new Promise<void>((resolve) => open.push(resolve)));
    const { app, programs, post, view, settled } = await setup({ gates });
    const save = vi.spyOn(programs, 'saveLines');
    await post('/camp/programs', payload);
    await app.inject({ method: 'DELETE', url, headers });
    await post('/camp/programs', payload);
    open[0]!();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(await save.mock.results[0]!.value).toBe(false);
    expect((await view()).state).toBe('building');
    open[1]!();
    await settled('ready');
  });

  it('ends the decisions when no position left has a wrong move to offer', async () => {
    const { app, settled } = await setup({
      live: level,
      rows: [unbuilt({ rating: 1250, understood: true, reached: 2 })],
    });
    expect((await settled('ready')).stages[2]!.state).toBe('open');
    const asked = await app.inject({ url: `${url}/decision?language=en`, headers });
    expect(asked.json()).toEqual({ question: null });
    const { stages } = await settled('ready');
    expect(stages.map((s) => s.state)).toEqual([
      'done',
      'done',
      'done',
      'open',
      'locked',
      'locked',
    ]);
  });

  it('asks a position past the lines, and counts it once it is decided well', async () => {
    const { app, post, settled } = await setup();
    await post('/camp/programs', payload);
    const before = await settled('ready');
    const ask = async () =>
      (await app.inject({ url: `${url}/decision?language=en`, headers })).json<{
        question: CampDecision;
      }>().question;
    const answer = (question: CampDecision, uci: string) =>
      post(`${url}/decision`, { slot: question.slot, uci, language: 'en', timeMs: 900 });
    const stage = async () => (await settled('ready')).stages[2]!;

    const first = await ask();
    expect(first.options.length).toBeGreaterThan(1);
    expect(first.hint.length).toBeGreaterThan(0);
    const { chess } = replay(START_FEN, first.moves);
    expect(chess.turn()).toBe('b');
    const best = (await engine.lines(chess.fen(), 1))[0]!.moves[0]!;
    const wrong = first.options.find((option) => option.uci !== best)!;

    const missed = (await answer(first, wrong.uci)).json<CampDecideAnswer>();
    expect(missed).toMatchObject({ correct: false, best: { uci: best } });
    expect(missed.refutation.length).toBeGreaterThan(0);
    expect((await stage()).done).toBe(0);
    expect((await ask()).slot).not.toBe(first.slot);

    const right = (await answer(first, best)).json<CampDecideAnswer>();
    expect(right).toMatchObject({ correct: true, refutation: [] });
    await answer(first, best);
    expect(await stage()).toMatchObject({ done: 1, total: before.stages[2]!.total });
    expect((await answer(first, 'a1a1')).statusCode).toBe(404);
    expect((await answer({ ...first, slot: '0|nowhere' }, best)).statusCode).toBe(404);
  });

  it('counts a game of the opening played to its end, with less help each time', async () => {
    const { app, post, settled } = await setup();
    await post('/camp/programs', payload);
    await settled('ready');
    const next = async () =>
      (await app.inject({ url: `${url}/game?stage=play`, headers })).json<{ game: CampGame }>()
        .game;
    const send = (moves: string[], more = {}) =>
      post(`${url}/game`, { stage: 'play', key: null, moves, timeMs: 1000, ...more });
    const game = await next();
    expect(game).toMatchObject({ key: null, color: 'black', help: 'full', from: null });
    const mate = [...game.moves, 'a7a6', 'f3g5', 'a6a5', 'd1f3', 'a5a4', 'f3f7'];
    expect((await send(mate.slice(0, -1))).statusCode).toBe(400);
    expect((await send(mate.slice(0, -1), { resigned: true })).statusCode).toBe(400);
    expect((await send(['f2f3', 'e7e5', 'g2g4', 'd8h4'])).statusCode).toBe(400);
    expect((await send(mate)).json()).toEqual({ success: true });
    await send(mate);
    expect((await settled('ready')).stages[3]!.done).toBe(1);
    expect((await next()).help).toBe('verdict');
  });

  it('gives back a win the player threw away until they win it', async () => {
    const thrown = (gameId: string, moves: string[]): ThrownWinRow => ({
      ...{ gameId, ply: moves.length + 1, color: 'white', moves },
      ...{ white: 'bob', black: 'al', playedAt: new Date('2026-12-01T00:00:00Z') },
    });
    const start = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'];
    const wins = [thrown('one', start), thrown('two', [...start.slice(0, 4), 'f1c4', 'd7d6'])];
    const [one, two] = wins.map(winKey) as [string, string];
    const copy = thrown('imported again', start);
    const { app, post, settled } = await setup({ wins: [...wins, copy] });
    await post('/camp/programs', payload);
    expect((await settled('ready')).stages[4]!.total).toBe(2);
    const next = async () =>
      (await app.inject({ url: `${url}/game?stage=finish`, headers })).json<{
        game: CampGame | null;
      }>().game;
    const send = (key: string | null, moves: string[], more = {}) =>
      post(`${url}/game`, { stage: 'finish', key, moves, timeMs: 1000, ...more });

    expect(await next()).toMatchObject({ key: one, color: 'white', moves: start });
    const lost = await send(one, [...start, 'h5h4'], { resigned: true });
    expect(lost.json()).toEqual({ success: false });
    expect(await next()).toMatchObject({ key: two });
    expect((await send(one, [...start, 'h5f7'])).json()).toEqual({ success: true });
    expect((await send(two, [...wins[1]!.moves, 'h5f7'])).json()).toEqual({ success: true });
    expect(await next()).toBeNull();
    expect((await settled('ready')).stages[4]).toMatchObject({ done: 2, total: 2 });
    expect((await send('gone', [...start, 'h5f7'])).statusCode).toBe(404);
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
