import { Coach, CoachBudget, MemoryStore } from '@sparring/coach';
import type { ServerMessage } from '@sparring/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../app.js';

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
    checks: { database: up, redis: up, engine: up },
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
