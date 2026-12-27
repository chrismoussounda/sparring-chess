import { Coach, CoachBudget, MemoryStore } from '@sparring/coach';
import type { ServerMessage } from '@sparring/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../app.js';
import { memoryPlayerRepo } from '../players/repo.js';
import { coachSubject } from './subject.js';

const up = () => Promise.resolve();
const store = new MemoryStore();
const coach = {
  service: new Coach({
    model: null,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 1000 }),
    cache: store,
    models: { fast: 'fast', deep: 'deep' },
  }),
  engine: {
    lines: async () => [{ moves: ['e7e5', 'g1f3'], score: { cp: -20 } }],
  },
};

let close: (() => Promise<void>) | undefined;
afterEach(() => close?.());

async function app(withCoach = true) {
  const server = await buildApp({
    webOrigin: 'http://localhost:5173',
    version: 'test',
    checks: { database: up, engine: up },
    engine: {
      play: async () => ({ uci: 'e7e5' }),
      offer: async () => null,
      evaluate: async () => 0,
    },
    coach: withCoach ? coach : null,
  });
  close = () => server.close();
  return server;
}

const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('POST /coach/ask', () => {
  it('streams the answer as JSON lines', async () => {
    const server = await app();
    const response = await server.inject({
      method: 'POST',
      url: '/coach/ask',
      payload: { fen: afterE4, question: 'What should I play?', lang: 'en' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/x-ndjson');
    const events = response.body
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(events.at(-1)).toEqual({
      type: 'done',
      source: 'facts',
      text: "The coach cannot answer right now. The engine's best line is 1... e5 2. Nf3 (-0.2).",
    });
  });

  it('refuses a bad position and answers 503 without an engine', async () => {
    const server = await app();
    const bad = await server.inject({
      method: 'POST',
      url: '/coach/ask',
      payload: { fen: 'nope', question: 'Hi', lang: 'en' },
    });
    expect(bad.statusCode).toBe(400);
    const unknown = await server.inject({
      method: 'POST',
      url: '/coach/ask',
      payload: { fen: afterE4, question: 'Hi', lang: 'en', about: { kind: 'trap', id: 'nope' } },
    });
    expect(unknown.statusCode).toBe(400);
    const trap = await server.inject({
      method: 'POST',
      url: '/coach/ask',
      payload: { fen: afterE4, question: 'Hi', lang: 'en', about: { kind: 'trap', id: 'scholar' } },
    });
    expect(trap.statusCode).toBe(200);
    await server.close();
    const offline = await app(false);
    const response = await offline.inject({
      method: 'POST',
      url: '/coach/ask',
      payload: { fen: afterE4, question: 'Hi', lang: 'fr' },
    });
    expect(response.statusCode).toBe(503);
  });
});

describe('the coach quota', () => {
  it('is counted for the player, else the account, else the address', () => {
    expect(coachSubject({ ip: '1.2.3.4' }, 'p1')).toBe('player:p1');
    const account = { id: 'a1', owns: async () => true, players: async () => [] };
    expect(coachSubject({ ip: '1.2.3.4', account }, null)).toBe('account:a1');
    expect(coachSubject({ ip: '1.2.3.4', account: null }, null)).toBe('ip:1.2.3.4');
  });

  it('follows the device token across addresses on /coach/ask and /ws/play', async () => {
    const subjects: string[] = [];
    class SpyBudget extends CoachBudget {
      override check(subject: string) {
        subjects.push(subject);
        return super.check(subject);
      }
      override claim(subject: string) {
        subjects.push(subject);
        return super.claim(subject);
      }
    }
    const spyStore = new MemoryStore();
    const players = memoryPlayerRepo();
    const server = await buildApp({
      webOrigin: 'http://localhost:5173',
      version: 'test',
      checks: { database: up, engine: up },
      engine: {
        play: async () => ({ uci: 'e7e5' }),
        offer: async () => null,
        evaluate: async () => 0,
      },
      coach: {
        ...coach,
        service: new Coach({
          model: {
            complete: async () => ({
              text: 'Play e5.',
              inputTokens: 1,
              outputTokens: 1,
              refused: false,
            }),
          },
          budget: new SpyBudget(spyStore, { messagesPerPlayer: 20, tokensPerDay: 1000 }),
          cache: spyStore,
          models: { fast: 'fast', deep: 'deep' },
        }),
      },
      players: {
        repo: players,
        jobs: { sync: async () => {}, analyse: async () => {} },
        chesscomExists: async () => true,
        lichessExists: async () => true,
      },
      chances: { players, repo: {} as never, profile: async () => null },
    });
    close = () => server.close();
    const created = await server.inject({
      method: 'POST',
      url: '/players',
      payload: { username: 'bob' },
    });
    const { token } = created.json<{ token: string }>();
    const playerId = players.rows[0]!.id;
    const ask = (remoteAddress: string, headers = {}) =>
      server.inject({
        method: 'POST',
        url: '/coach/ask',
        payload: { fen: afterE4, question: 'What now?', lang: 'en' },
        headers,
        remoteAddress,
      });
    await ask('10.0.0.1', { authorization: `Bearer ${token}` });
    await ask('10.0.0.2', { authorization: `Bearer ${token}` });
    await ask('10.0.0.3');
    // Each question checks the quota before the engine runs, then claims it before the model.
    expect(subjects).toEqual(
      [`player:${playerId}`, `player:${playerId}`, 'ip:10.0.0.3'].flatMap((s) => [s, s]),
    );

    subjects.length = 0;
    const address = await server.listen({ host: '127.0.0.1', port: 0 });
    const ws = new WebSocket(`${address.replace('http', 'ws')}/ws/play`);
    await new Promise((resolve) => ws.once('open', resolve));
    const inbox: ServerMessage[] = [];
    ws.on('message', (data) => inbox.push(JSON.parse(String(data)) as ServerMessage));
    ws.send(
      JSON.stringify({
        type: 'game.start',
        color: 'white',
        rating: 1200,
        timeControl: null,
        token,
        coach: { level: 'every', tone: 'neutral', lang: 'en' },
      }),
    );
    while (!inbox.some((m) => m.type === 'game.started')) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    ws.send(JSON.stringify({ type: 'coach.ask', id: 'q1', question: 'What now?' }));
    while (subjects.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(subjects[0]).toBe(`player:${playerId}`);
    ws.terminate();
  });
});

describe('coaching over /ws/play', () => {
  it('reviews the player move and keeps it in the snapshot', async () => {
    const server = await app();
    const address = await server.listen({ host: '127.0.0.1', port: 0 });
    const ws = new WebSocket(`${address.replace('http', 'ws')}/ws/play`);
    await new Promise((resolve) => ws.once('open', resolve));
    const inbox: ServerMessage[] = [];
    ws.on('message', (data) => inbox.push(JSON.parse(String(data)) as ServerMessage));
    const waitFor = async (type: ServerMessage['type']) => {
      for (;;) {
        const index = inbox.findIndex((m) => m.type === type);
        if (index >= 0) return inbox.splice(index, 1)[0]!;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    };
    const send = (message: unknown) => ws.send(JSON.stringify(message));

    send({
      type: 'game.start',
      color: 'white',
      rating: 1200,
      timeControl: null,
      coach: { level: 'every', tone: 'neutral', lang: 'en' },
    });
    const started = await waitFor('game.started');
    expect(started).toMatchObject({ game: { coach: { level: 'every' }, reviews: [] } });
    send({ type: 'move', uci: 'e2e4' });
    expect(await waitFor('move.review')).toMatchObject({ review: { ply: 1 } });
    expect(await waitFor('coach.done')).toMatchObject({ message: { id: 'ply-1', ply: 1 } });
    const gameId = started.type === 'game.started' ? started.game.gameId : '';
    send({ type: 'game.resume', gameId });
    const resumed = await waitFor('game.started');
    expect(resumed).toMatchObject({ game: { reviews: [{ ply: 1 }], comments: [{ id: 'ply-1' }] } });
    ws.terminate();
  });
});
