import { campTurnSchema } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { CampCardRow, CampRepo, SavedCampRepo, SavedCampRow } from '@sparring/db';
import type { Maia3Policy } from '@sparring/engine';
import type { PlayEngine } from '../play/engine.js';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { campRoutes } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };
const NOW = new Date('2026-12-23T12:00:00Z');

function fakeEngine(lines: Record<string, { score: { cp: number }; pv: string[] }>): PlayEngine {
  return {
    play: vi.fn(async () => ({ uci: 'e7e5' })),
    offer: async () => null,
    evaluate: async () => 0,
    line: async (fen) =>
      lines[fen.split(' ').slice(0, 2).join(' ')] ?? { score: { cp: 0 }, pv: [] },
  };
}

function memoryCards(): CampRepo & { rows: Map<string, CampCardRow & { playerId: string }> } {
  const rows = new Map<string, CampCardRow & { playerId: string }>();
  return {
    rows,
    save: async (playerId, input, dueAt, missed) => {
      const same = [...rows.values()].find(
        (r) => r.playerId === playerId && r.color === input.color && r.fen === input.fen,
      );
      if (same) {
        if (missed && same.nextDueAt && same.nextDueAt > dueAt) same.nextDueAt = dueAt;
        return same.id;
      }
      const id = `00000000-0000-4000-8000-00000000000${rows.size + 1}`;
      rows.set(id, { ...input, id, playerId, card: null, nextDueAt: dueAt, timesSeen: 0 });
      return id;
    },
    get: async (playerId, id) => {
      const row = rows.get(id);
      return row && row.playerId === playerId ? row : null;
    },
    graded: async (_playerId, id, card, dueAt, _fixed, at) => {
      const row = rows.get(id)!;
      if (row.nextDueAt && row.nextDueAt > at) return false;
      rows.set(id, { ...row, card, nextDueAt: dueAt, timesSeen: row.timesSeen + 1 });
      return true;
    },
  };
}

function memorySaved(): SavedCampRepo & { rows: (SavedCampRow & { playerId: string })[] } {
  const rows: (SavedCampRow & { playerId: string })[] = [];
  return {
    rows,
    list: async (playerId) =>
      rows.filter((r) => r.playerId === playerId).map(({ playerId: _owner, ...row }) => row),
    save: async (playerId, input, at) => {
      const same = rows.find((r) => r.playerId === playerId && r.plan === input.plan);
      if (same) {
        Object.assign(same, input, { updatedAt: at });
        return same.id;
      }
      const id = `00000000-0000-4000-8000-00000000010${rows.length + 1}`;
      rows.push({ ...input, id, playerId, updatedAt: at });
      return id;
    },
    remove: async (playerId, id) => {
      const i = rows.findIndex((r) => r.playerId === playerId && r.id === id);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
  };
}

async function setup(
  engine: PlayEngine,
  explorer: Parameters<typeof campRoutes>[1]['explorer'] = null,
  cards: CampRepo | null = null,
  maia: Parameters<typeof campRoutes>[1]['maia'] = null,
  saved: SavedCampRepo | null = null,
) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const app = Fastify();
  await app.register(campRoutes, { players, engine, explorer, maia, cards, saved, now: () => NOW });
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

  it('asks Maia for the branches when the explorer is missing, fails or is slow', async () => {
    const policy = vi.fn(async (): Promise<Maia3Policy[]> => [
      { moves: { c7c5: 0.3, e7e5: 0.5, a7a6: 0.03, d7d5: 0.17 }, wdl: [0, 0, 0], after: {} },
    ]);
    const maia = { health: async () => ({ model: 'test' }), policy };
    const failing = vi.fn(async () => {
      throw new Error('explorer down');
    });
    const slow = vi.fn(() => new Promise<never>(() => {}));
    for (const explorer of [null, failing, slow]) {
      const app = await setup(fakeEngine({}), explorer, null, maia);
      const res = await app.inject({
        method: 'POST',
        url: '/camp/turn',
        headers: auth,
        payload: { color: 'white', moves: ['e2e4', 'c7c5'], elo: 1200, language: 'en' },
      });
      const turn = campTurnSchema.parse(res.json());
      expect(turn.branches.map((b) => [b.san, b.share])).toEqual([
        ['e5', 0.5],
        ['c5', 0.3],
        ['d5', 0.17],
      ]);
    }
    expect(policy).toHaveBeenCalledWith([
      expect.objectContaining({ moves: ['e2e4'], eloSelf: expect.any(Number) }),
    ]);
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

describe('a move the camp never marks down', () => {
  const turn = async (engine: PlayEngine, payload: object) => {
    const app = await setup(engine);
    const res = await app.inject({ method: 'POST', url: '/camp/turn', headers: auth, payload });
    return campTurnSchema.parse(res.json()).judged;
  };

  it('is the move of the opening being studied', async () => {
    const engine = fakeEngine({
      [START]: { score: { cp: 30 }, pv: ['e2e4'] },
      'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b': { score: { cp: 20 }, pv: ['e7e5'] },
    });
    const request = { color: 'white', moves: ['c2c4'], elo: 2000, language: 'en' };
    expect(await turn(engine, request)).toMatchObject({ verdict: 'inaccurate' });
    expect(await turn(engine, { ...request, opening: 'english' })).toMatchObject({
      verdict: 'logical',
      drop: 0,
    });
  });

  it('is the engine’s own move, whatever rule it bends', async () => {
    const engine = (pv: string) => fakeEngine({ [START]: { score: { cp: 0 }, pv: [pv] } });
    const request = { color: 'white', moves: ['a2a4'], elo: 1200, language: 'en' };
    expect(await turn(engine('e2e4'), request)).toMatchObject({
      verdict: 'loose',
      principles: ['flank-pawn'],
    });
    expect(await turn(engine('a2a4'), request)).toMatchObject({
      verdict: 'logical',
      principles: [],
    });
  });

  describe('is a move the plan on screen asks for', () => {
    const italian = 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b1c3 g8f6 h2h3 e8g8 d2d3 d7d6 c1e3'.split(' ');
    const reply = (move: string) => ({
      color: 'black',
      moves: [...italian, move],
      elo: 1200,
      language: 'en',
    });
    const before = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NPBN1P/PPP2PP1/R2QK2R b';
    const engine = (cp: number): PlayEngine => ({
      ...fakeEngine({ [before]: { score: { cp }, pv: ['c5e3'] } }),
      play: async () => ({ uci: 'd1d2' }),
    });

    it('while it is sound', async () => {
      // ...h6 is in the plan of the pawn structure, ...a6 in the one of the opening.
      for (const move of ['h7h6', 'a7a6']) {
        expect(await turn(engine(0), reply(move))).toMatchObject({
          verdict: 'logical',
          principles: [],
        });
      }
      expect(await turn(engine(0), reply('a7a5'))).toMatchObject({
        verdict: 'loose',
        principles: ['flank-pawn'],
      });
    });

    it('but not twice for the same piece and square', async () => {
      const once = 'd2d4 d7d5 c1f4 g8f6 e2e3 c7c5 c2c3 e7e6 g1f3 a7a6 f3e5'.split(' ');
      const plain = { ...fakeEngine({}), play: async () => ({ uci: 'a6a5' }) };
      const payload = { color: 'white', elo: 1200, language: 'en' };
      expect(await turn(plain, { ...payload, moves: once })).toMatchObject({
        verdict: 'logical',
      });
      const again = [...once, 'h7h6', 'e5f3', 'b7b6', 'f3e5'];
      expect(await turn(plain, { ...payload, moves: again })).toMatchObject({
        verdict: 'loose',
        principles: expect.arrayContaining(['same-piece-twice']),
      });
    });

    it('but keeps the reason once it costs too much', async () => {
      expect(await turn(engine(300), reply('h7h6'))).toMatchObject({
        verdict: 'mistake',
        principles: ['flank-pawn'],
      });
    });
  });
});

it('fails the turn when the engine finds no move, so the player can retry', async () => {
  const engine = { ...fakeEngine({}), play: async () => null };
  const app = await setup(engine);
  const res = await app.inject({
    method: 'POST',
    url: '/camp/turn',
    headers: auth,
    payload: { color: 'white', moves: ['e2e4'], elo: 1200, language: 'en' },
  });
  expect(res.statusCode).toBe(500);
});

describe('saved camps', () => {
  const camp = {
    color: 'white',
    opening: 'italian',
    elo: 1200,
    personality: 'human',
    moves: ['e2e4', 'e7e5'],
    judged: [{ verdict: 'logical', principles: ['centre-pawn'] }],
  };

  it('keeps one camp per set of settings, lists it and drops it', async () => {
    const saved = memorySaved();
    const app = await setup(fakeEngine({}), null, null, null, saved);
    const put = (payload: object) =>
      app.inject({ method: 'PUT', url: '/camp/saved', headers: auth, payload });
    const first = await put(camp);
    expect(first.statusCode).toBe(200);
    const { id } = first.json();
    const longer = { ...camp, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] };
    expect((await put(longer)).json().id).toBe(id);
    expect((await put({ ...camp, elo: 1600 })).json().id).not.toBe(id);

    const list = await app.inject({ method: 'GET', url: '/camp/saved', headers: auth });
    expect(list.json()).toEqual([
      { ...longer, id, over: false, updatedAt: NOW.toISOString() },
      expect.objectContaining({ elo: 1600 }),
    ]);

    const gone = await app.inject({ method: 'DELETE', url: `/camp/saved/${id}`, headers: auth });
    expect(gone.statusCode).toBe(204);
    expect(saved.rows.map((r) => r.elo)).toEqual([1600]);
    const again = await app.inject({ method: 'DELETE', url: `/camp/saved/${id}`, headers: auth });
    expect(again.statusCode).toBe(404);
  });

  it('keeps a finished camp, whoever ended the game', async () => {
    const app = await setup(fakeEngine({}), null, null, null, memorySaved());
    const won = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];
    const lost = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
    for (const [elo, moves] of [
      [1200, won],
      [1600, lost],
    ] as const) {
      const payload = { ...camp, elo, moves };
      const res = await app.inject({ method: 'PUT', url: '/camp/saved', headers: auth, payload });
      expect(res.statusCode).toBe(200);
    }
    const list = await app.inject({ method: 'GET', url: '/camp/saved', headers: auth });
    expect(list.json()).toEqual([
      expect.objectContaining({ moves: won, over: true }),
      expect.objectContaining({ moves: lost, over: true }),
    ]);
  });

  it('refuses a line that is not the player’s to move, an illegal one and a stranger', async () => {
    const app = await setup(fakeEngine({}), null, null, null, memorySaved());
    const put = (payload: object, headers: Record<string, string> = auth) =>
      app.inject({ method: 'PUT', url: '/camp/saved', headers, payload });
    expect((await put({ ...camp, moves: ['e2e4'] })).statusCode).toBe(400);
    expect((await put({ ...camp, moves: ['e2e5', 'e7e5'] })).statusCode).toBe(400);
    expect((await put({ ...camp, personality: 'coach' })).statusCode).toBe(400);
    expect((await put(camp, {})).statusCode).toBe(401);
    const list = await app.inject({ method: 'GET', url: '/camp/saved' });
    expect(list.statusCode).toBe(401);
  });
});

describe('camp cards', () => {
  it('keeps one card for a position reached by two move orders', async () => {
    const cards = memoryCards();
    const app = await setup(fakeEngine({}), null, cards);
    const save = (moves: string[]) =>
      app.inject({
        method: 'POST',
        url: '/camp/cards',
        headers: auth,
        payload: { color: 'black', moves, elo: 1200 },
      });
    const first = await save(['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5']);
    const second = await save(['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'd7d5', 'c1g5']);
    expect(second.json().id).toBe(first.json().id);
    expect(cards.rows.size).toBe(1);
  });

  it('brings a learned card back only for a missed position', async () => {
    const cards = memoryCards();
    const app = await setup(fakeEngine({}), null, cards);
    const save = (missed: boolean) =>
      app.inject({
        method: 'POST',
        url: '/camp/cards',
        headers: auth,
        payload: { color: 'white', moves: ['e2e4', 'c7c5'], elo: 1200, missed },
      });
    const { id } = (await save(false)).json();
    const later = new Date('2027-01-20T12:00:00Z');
    cards.rows.set(id, { ...cards.rows.get(id)!, nextDueAt: later });
    await save(false);
    expect(cards.rows.get(id)?.nextDueAt).toEqual(later);
    await save(true);
    expect(cards.rows.get(id)?.nextDueAt).toEqual(new Date('2026-12-24T12:00:00Z'));
  });

  it('saves a position to review once, then grades it once when due', async () => {
    const cards = memoryCards();
    const app = await setup(fakeEngine({}), null, cards);
    const save = () =>
      app.inject({
        method: 'POST',
        url: '/camp/cards',
        headers: auth,
        payload: { color: 'white', moves: ['e2e4', 'c7c5'], elo: 1200 },
      });
    const first = await save();
    expect(first.statusCode).toBe(201);
    const { id } = first.json();
    expect((await save()).json().id).toBe(id);
    expect(cards.rows.get(id)?.nextDueAt).toEqual(new Date('2026-12-24T12:00:00Z'));

    const early = await app.inject({
      method: 'POST',
      url: `/camp/cards/${id}/grade`,
      headers: auth,
      payload: { verdict: 'logical' },
    });
    expect(early.json().dueAt).toBe('2026-12-24T12:00:00.000Z');
    expect(cards.rows.get(id)?.timesSeen).toBe(0);
    cards.rows.set(id, { ...cards.rows.get(id)!, nextDueAt: NOW });

    const view = await app.inject({ url: `/camp/cards/${id}`, headers: auth });
    expect(view.json()).toEqual({
      id,
      color: 'white',
      moves: ['e2e4', 'c7c5'],
      opening: null,
      elo: 1200,
    });

    const good = await app.inject({
      method: 'POST',
      url: `/camp/cards/${id}/grade`,
      headers: auth,
      payload: { verdict: 'logical' },
    });
    const again = await app.inject({
      method: 'POST',
      url: `/camp/cards/${id}/grade`,
      headers: auth,
      payload: { verdict: 'mistake' },
    });
    expect(new Date(good.json().dueAt) > NOW).toBe(true);
    expect(again.json().dueAt).toBe(good.json().dueAt);
    expect(cards.rows.get(id)?.timesSeen).toBe(1);
  });

  it("refuses a position where the opponent is to move, and other players' cards", async () => {
    const cards = memoryCards();
    const app = await setup(fakeEngine({}), null, cards);
    const wrongSide = await app.inject({
      method: 'POST',
      url: '/camp/cards',
      headers: auth,
      payload: { color: 'white', moves: ['e2e4'], elo: 1200 },
    });
    expect(wrongSide.statusCode).toBe(400);
    const missing = await app.inject({
      url: '/camp/cards/00000000-0000-4000-8000-000000000009',
      headers: auth,
    });
    expect(missing.statusCode).toBe(404);
    const stranger = await app.inject({
      method: 'POST',
      url: '/camp/cards',
      payload: { color: 'white', moves: ['e2e4', 'e7e5'], elo: 1200 },
    });
    expect(stranger.statusCode).toBe(401);
  });
});
