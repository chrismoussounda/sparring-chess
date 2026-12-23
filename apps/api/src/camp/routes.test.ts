import { campTurnSchema } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { PlayEngine } from '../play/engine.js';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { campRoutes } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };

function fakeEngine(lines: Record<string, { score: { cp: number }; pv: string[] }>): PlayEngine {
  return {
    play: vi.fn(async () => ({ uci: 'e7e5' })),
    offer: async () => null,
    evaluate: async () => 0,
    line: async (fen) =>
      lines[fen.split(' ').slice(0, 2).join(' ')] ?? { score: { cp: 0 }, pv: [] },
  };
}

async function setup(
  engine: PlayEngine,
  explorer: Parameters<typeof campRoutes>[1]['explorer'] = null,
) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const app = Fastify();
  await app.register(campRoutes, { players, engine, explorer });
  return app;
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w';
const AFTER_NC3 = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b';

describe('POST /camp/turn', () => {
  it('backs a sound move, answers it and briefs the next one', async () => {
    const engine = fakeEngine({
      [START]: { score: { cp: 30 }, pv: ['e2e4'] },
      [AFTER_NC3]: { score: { cp: -10 }, pv: ['d7d5'] },
    });
    const explorer = vi.fn(async () => ({
      white: 0,
      draws: 0,
      black: 0,
      opening: null,
      moves: [
        {
          uci: 'e7e5',
          san: 'e5',
          white: 60,
          draws: 10,
          black: 30,
          averageRating: null,
          opening: null,
        },
        {
          uci: 'd7d5',
          san: 'd5',
          white: 30,
          draws: 5,
          black: 15,
          averageRating: null,
          opening: null,
        },
        {
          uci: 'a7a5',
          san: 'a5',
          white: 1,
          draws: 0,
          black: 0,
          averageRating: null,
          opening: null,
        },
      ],
    }));
    const app = await setup(engine, explorer);
    const res = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: ['b1c3'], elo: 1200, language: 'en' },
    });
    expect(res.statusCode).toBe(200);
    const turn = campTurnSchema.parse(res.json());
    expect(turn.judged).toMatchObject({
      san: 'Nc3',
      verdict: 'logical',
      best: { uci: 'e2e4', san: 'e4' },
      text: expect.stringContaining('The engine prefers e4, but your move makes sense.'),
    });
    expect(turn.reply).toMatchObject({ uci: 'e7e5', san: 'e5' });
    expect(turn.branches.map((b) => b.san)).toEqual(['e5', 'd5']);
    expect(turn.brief.lines).toContain('Your king is still in the centre: think about castling.');
    expect(turn.over).toBe(false);
  });

  it('never marks down the engine’s own move for search noise', async () => {
    const engine = fakeEngine({
      [START]: { score: { cp: 80 }, pv: ['e2e4'] },
      ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b']: { score: { cp: -20 }, pv: ['e7e5'] },
    });
    const app = await setup(engine);
    const res = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: ['e2e4'], elo: 2000, language: 'en' },
    });
    expect(res.json().judged).toMatchObject({ verdict: 'logical', drop: 0, best: null });
  });

  it('steers the opponent along the chosen opening', async () => {
    const engine = fakeEngine({});
    const app = await setup(engine);
    await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: ['e2e4'], opening: 'italian', elo: 1500, language: 'fr' },
    });
    expect(engine.play).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ steer: { line: expect.arrayContaining(['e2e4', 'e7e5']) } }),
    );
  });

  it('only briefs when the player moves first', async () => {
    const app = await setup(fakeEngine({}));
    const res = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: [], elo: 1200, language: 'fr' },
    });
    expect(res.json()).toMatchObject({ judged: null, reply: null });
    expect(res.json().brief.lines.length).toBeGreaterThan(0);
  });

  it('lets the opponent open when the player has Black', async () => {
    const engine = fakeEngine({});
    engine.play = vi.fn(async () => ({ uci: 'e2e4' }));
    const app = await setup(engine);
    const res = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'black', moves: [], elo: 1200, language: 'en' },
    });
    const turn = campTurnSchema.parse(res.json());
    expect(turn.judged).toBeNull();
    expect(turn.reply).toMatchObject({ uci: 'e2e4', san: 'e4' });
    expect(turn.brief.lines.length).toBeGreaterThan(0);
  });

  it('explains a branch the player picked without playing for the opponent', async () => {
    const engine = fakeEngine({});
    const app = await setup(engine);
    const res = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: ['e2e4', 'c7c5'], elo: 1200, language: 'en' },
    });
    const turn = campTurnSchema.parse(res.json());
    expect(engine.play).not.toHaveBeenCalled();
    expect(turn.judged).toBeNull();
    expect(turn.reply).toMatchObject({ uci: 'c7c5', san: 'c5' });
    expect(turn.reply?.text).toMatch(/^Your opponent plays c5/);
  });

  it('refuses illegal moves and unknown devices', async () => {
    const app = await setup(fakeEngine({}));
    const illegal = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      headers: auth,
      payload: { color: 'white', moves: ['e2e5'], elo: 1200, language: 'en' },
    });
    expect(illegal.statusCode).toBe(400);
    const stranger = await app.inject({
      method: 'POST',
      url: '/camp/turn',
      payload: { color: 'white', moves: [], elo: 1200, language: 'en' },
    });
    expect(stranger.statusCode).toBe(401);
  });
});
