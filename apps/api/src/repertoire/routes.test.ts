import { Coach, CoachBudget, MemoryStore } from '@sparring/coach';
import type {
  GameOpening,
  OpeningFixRow,
  OpeningGameRow,
  RepertoireMoveRow,
  RepertoireRepo,
} from '@sparring/db';
import { openingPositions, starterById, starterMoves } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { LineEngine } from '../coach/gameCoach.js';
import { LichessExplorer } from '../explorer/lichess.js';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { repertoireRoutes } from './routes.js';

const fixedAt = new Date('2026-12-02');

function memoryRepertoire(): RepertoireRepo {
  const rows = new Map<
    string,
    RepertoireMoveRow & { color: string; playerId: string; card: unknown }
  >();
  const key = (playerId: string, color: string, m: { position: string; uci: string }) =>
    `${playerId}|${color}|${m.position}|${m.uci}`;
  const fixes = new Map<string, OpeningFixRow>();
  const dismissed = new Map<string, OpeningFixRow>();
  return {
    moves: async (playerId, color) =>
      [...rows.values()]
        .filter((r) => r.playerId === playerId && r.color === color)
        .map(({ position, uci, san, own, card }) => ({ position, uci, san, own, card })),
    change: async (playerId, color, { remove, add }) => {
      for (const move of remove) rows.delete(key(playerId, color, move));
      let added = 0;
      for (const move of add) {
        const k = key(playerId, color, move);
        if (rows.has(k)) continue;
        rows.set(k, { ...move, playerId, color, card: null });
        added += 1;
      }
      return added;
    },
    review: async (playerId, color, review) => {
      const row = rows.get(key(playerId, color, review));
      if (!row?.own) return false;
      row.card = review.card;
      return true;
    },
    fixes: async (playerId, color) =>
      [...fixes.entries()]
        .filter(([k]) => k.startsWith(`${playerId}|${color}|`))
        .map(([, fix]) => fix),
    addFixes: async (playerId, color, add) => {
      const added: string[] = [];
      for (const fix of add) {
        const k = `${playerId}|${color}|${fix.position}`;
        if ((fixes.get(k) ?? dismissed.get(k))?.habit.uci === fix.habit.uci) continue;
        dismissed.delete(k);
        fixes.set(k, { ...fix, card: null, createdAt: fixedAt });
        added.push(fix.position);
      }
      return added;
    },
    reviewFix: async (playerId, color, review) => {
      const fix = fixes.get(`${playerId}|${color}|${review.position}`);
      if (!fix) return false;
      fix.card = review.card;
      return true;
    },
    removeFix: async (playerId, color, position) => {
      const k = `${playerId}|${color}|${position}`;
      const fix = fixes.get(k);
      if (!fix) return false;
      fixes.delete(k);
      dismissed.set(k, fix);
      return true;
    },
  };
}

const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const auth = { authorization: 'Bearer bob-token' };

const GAME_ID = '00000000-0000-4000-8000-000000000001';

async function setup(
  options: {
    hang?: boolean;
    level?: 'new' | 'standard';
    repo?: RepertoireRepo;
    blackGames?: OpeningGameRow[];
    coach?: { service: Coach; engine: LineEngine } | null;
  } = {},
) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  if (options.level) await players.setLevel(bob.id, options.level);
  const games: GameOpening[] = [
    {
      gameId: GAME_ID,
      playerId: bob.id,
      color: 'white',
      openingName: 'Sicilian Defense: Alapin',
      positions: openingPositions('1. e4 c5 2. c3 *'),
    },
  ];
  await players.addToken(bob.id, hashToken('bob-token'));
  const explorer = new LichessExplorer({
    token: 't',
    cache: new MemoryStore(),
    fetch: (async (url: URL) => {
      if (options.hang) await new Promise(() => undefined);
      const fen = new URL(url).searchParams.get('fen');
      const moves =
        fen === `${afterE4} 0 1`
          ? [
              { uci: 'e7e5', san: 'e5', white: 60, draws: 0, black: 0 },
              { uci: 'c7c5', san: 'c5', white: 40, draws: 0, black: 0 },
            ]
          : [];
      const total = moves.reduce((sum, m) => sum + m.white, 0);
      return new Response(JSON.stringify({ white: total, draws: 0, black: 0, moves }));
    }) as typeof fetch,
  });
  const app = Fastify();
  await app.register(repertoireRoutes, {
    repo: options.repo ?? memoryRepertoire(),
    players,
    explorer,
    drillLookupMs: 50,
    coach: options.coach ?? null,
    positions: {
      openings: async (filter) =>
        games.filter((g) =>
          'gameId' in filter ? g.gameId === filter.gameId : g.playerId === filter.playerId,
        ),
      openingGames: async (playerId, color, { limit }) =>
        playerId === bob.id && color === 'black' ? (options.blackGames ?? []).slice(0, limit) : [],
    },
  });
  return app;
}

const addLine = (app: Awaited<ReturnType<typeof setup>>, moves: string[], replace = false) =>
  app.inject({
    method: 'POST',
    url: '/repertoire/white/lines',
    headers: auth,
    payload: { moves, replace },
  });

describe('repertoire routes', () => {
  it('needs a device player and a known color', async () => {
    const app = await setup();
    expect((await app.inject({ url: '/repertoire/white' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/repertoire/green', headers: auth })).statusCode).toBe(404);
  });

  it('adds lines, refuses a second own move unless replaced, and drops what it cut off', async () => {
    const app = await setup();
    expect((await addLine(app, ['e2e4', 'e7e5', 'g1f3'])).json().moves).toHaveLength(3);
    expect((await addLine(app, ['e2e5'])).statusCode).toBe(400);

    const refused = await addLine(app, ['d2d4']);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().replaced).toMatchObject([{ san: 'e4' }]);

    const replaced = await addLine(app, ['d2d4', 'd7d5'], true);
    expect(replaced.json().moves.map((m: { san: string }) => m.san)).toEqual(['d4', 'd5']);
  });

  it('removes a move with the branch after it', async () => {
    const app = await setup();
    await addLine(app, ['e2e4', 'e7e5', 'g1f3']);
    await addLine(app, ['e2e4', 'c7c5', 'g1f3']);
    const response = await app.inject({
      method: 'DELETE',
      url: '/repertoire/white/moves',
      headers: auth,
      query: { position: afterE4, uci: 'c7c5' },
    });
    expect(response.json().moves.map((m: { san: string }) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('imports PGN variations and keeps existing own moves', async () => {
    const app = await setup();
    await addLine(app, ['e2e4', 'c7c5', 'b1c3']);
    const response = await app.inject({
      method: 'POST',
      url: '/repertoire/white/import',
      headers: auth,
      payload: { pgn: '1. e4 e5 (1... c5 2. Nf3 d6) 2. Nf3 *' },
    });
    expect(response.json()).toEqual({ added: 2, conflicts: 1 });
  });

  it('reports the coverage from the explorer', async () => {
    const app = await setup();
    await addLine(app, ['e2e4', 'e7e5', 'g1f3']);
    const response = await app.inject({ url: '/repertoire/white/coverage', headers: auth });
    expect(response.json()).toMatchObject({
      covered: 0.6,
      gaps: [{ kind: 'reply', move: { san: 'c5' }, share: 0.4 }],
    });
  });

  it('drills the most played reply first and schedules the answers', async () => {
    const app = await setup();
    await addLine(app, ['e2e4', 'c7c5', 'g1f3']);
    await addLine(app, ['e2e4', 'e7e5', 'g1f3']);
    const due = await app.inject({ url: '/repertoire/due', headers: auth });
    expect(due.json().white).toEqual({ due: 0, new: 3, total: 3 });

    const learn = await app.inject({ url: '/repertoire/white/drill?mode=learn', headers: auth });
    const lines = learn.json().lines as { moves: { san: string }[] }[];
    expect(lines.map((line) => line.moves.map((m) => m.san).join(' '))).toEqual([
      'e4 e5 Nf3',
      'e4 c5 Nf3',
    ]);

    const answer = (payload: object) =>
      app.inject({ method: 'POST', url: '/repertoire/white/drill', headers: auth, payload });
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
    const saved = await answer({ position: start, uci: 'e2e4', result: 'missed', timeMs: 900 });
    expect(saved.json().card.lapses).toBe(0);
    expect(saved.json().card.reps).toBe(1);
    expect(
      (await answer({ position: afterE4, uci: 'e7e5', result: 'clean', timeMs: 1 })).statusCode,
    ).toBe(404);
    expect(
      (await answer({ position: start, uci: 'e2e4', result: 'nope', timeMs: 1 })).statusCode,
    ).toBe(400);
    const after = await app.inject({ url: '/repertoire/due', headers: auth });
    expect(after.json().white).toEqual({ due: 0, new: 2, total: 3 });
  });

  it('drills without reply shares when the explorer does not answer in time', async () => {
    const app = await setup({ hang: true });
    await addLine(app, ['e2e4', 'c7c5', 'g1f3']);
    await addLine(app, ['e2e4', 'e7e5', 'g1f3']);
    const learn = await app.inject({ url: '/repertoire/white/drill?mode=learn', headers: auth });
    expect(learn.statusCode).toBe(200);
    expect(learn.json().lines).toHaveLength(2);
  });

  it('finds where a game left the repertoire', async () => {
    const app = await setup();
    expect((await app.inject({ url: '/repertoire/book' })).statusCode).toBe(401);
    await addLine(app, ['e2e4', 'e7e5', 'g1f3']);
    const book = await app.inject({ url: `/repertoire/book/${GAME_ID}`, headers: auth });
    expect(book.json()).toMatchObject({
      color: 'white',
      exit: { kind: 'opponent', ply: 2, played: { san: 'c5' }, prepared: [{ san: 'e5' }] },
      theory: { games: 40, share: 0.4 },
    });
    const summary = await app.inject({ url: '/repertoire/book', headers: auth });
    expect(summary.json().openings).toEqual([
      {
        color: 'white',
        name: 'Sicilian Defense',
        games: 1,
        averageMove: 1,
        you: 0,
        opponent: 1,
        end: 0,
        stayed: 0,
      },
    ]);
    const other = '00000000-0000-4000-8000-000000000002';
    expect((await app.inject({ url: `/repertoire/book/${other}`, headers: auth })).statusCode).toBe(
      404,
    );
  });
  it('builds the repertoire from the games and reports where it differs from the saved one', async () => {
    const game = (pgn: string, analysis: Record<number, { drop: number; best: string }> = {}) => ({
      score: 0.5,
      playedAt: new Date('2026-12-01'),
      plies: openingPositions(pgn).map((p) => ({
        ...p,
        drop: analysis[p.ply]?.drop ?? null,
        best: analysis[p.ply]?.best ?? null,
      })),
    });
    const blackGames = Array.from({ length: 4 }, () =>
      game('1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 *', { 6: { drop: 6, best: 'f8c5' } }),
    );
    const app = await setup({ blackGames });
    const starter = await app.inject({
      method: 'POST',
      url: '/repertoire/black/starter',
      headers: auth,
      payload: { key: 'caro-kann', depth: 4 },
    });
    expect(starter.statusCode).toBe(200);

    const response = await app.inject({ url: '/repertoire/black/from-games', headers: auth });
    expect(response.statusCode).toBe(200);
    const view = response.json();
    expect(view.games).toBe(4);
    expect(view.own.map((m: { san: string }) => m.san)).toEqual(['e5', 'Nc6', 'h6']);
    expect(view.own[2]).toMatchObject({ verdict: 'problem', better: { san: 'Bc5' } });
    expect(view.preview.conflicts).toHaveLength(1);
    expect(view.preview.conflicts[0]).toMatchObject({
      line: ['e2e4'],
      saved: { san: 'c6' },
      played: { san: 'e5' },
    });
    expect(view.preview.added).toBe(0);
  });

  it('rebuilds from the games, saves a fix per problem move and follows it in later games', async () => {
    const game = (
      pgn: string,
      playedAt: string,
      analysis: Record<number, { drop: number; best: string }> = {},
    ) => ({
      score: 0.5,
      playedAt: new Date(playedAt),
      plies: openingPositions(pgn).map((p) => ({
        ...p,
        drop: analysis[p.ply]?.drop ?? null,
        best: analysis[p.ply]?.best ?? null,
      })),
    });
    const blackGames = [
      ...Array.from({ length: 4 }, () =>
        game('1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 *', '2026-12-01', { 6: { drop: 6, best: 'f8c5' } }),
      ),
      ...Array.from({ length: 3 }, () => game('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *', '2026-12-05')),
    ];
    const app = await setup({ blackGames });
    await app.inject({
      method: 'POST',
      url: '/repertoire/black/starter',
      headers: auth,
      payload: { key: 'caro-kann', depth: 4 },
    });
    const rebuild = () =>
      app.inject({ method: 'POST', url: '/repertoire/black/from-games', headers: auth });
    expect(
      (await app.inject({ method: 'POST', url: '/repertoire/black/from-games' })).statusCode,
    ).toBe(401);

    const first = await rebuild();
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ replaced: 1, fixes: 1 });
    expect(first.json().added).toBeGreaterThan(0);
    expect((await rebuild()).json()).toEqual({ replaced: 0, added: 0, fixes: 0 });

    const saved = await app.inject({ url: '/repertoire/black', headers: auth });
    expect(saved.json().moves.map((m: { san: string }) => m.san)).not.toContain('c6');

    const fixes = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(fixes.json().fixes).toEqual([
      expect.objectContaining({
        line: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'],
        habit: { uci: 'h7h6', san: 'h6' },
        fix: { uci: 'f8c5', san: 'Bc5' },
        since: fixedAt.toISOString(),
        progress: { reached: 3, fixPlayed: 3, habitPlayed: 0, streak: 3, status: 'fixed' },
      }),
    ]);
    const white = await app.inject({ url: '/repertoire/white/fixes', headers: auth });
    expect(white.json()).toEqual({ fixes: [] });

    const sans = (line: { moves: { san: string }[] }) => line.moves.map((m) => m.san).join(' ');
    const learn = await app.inject({ url: '/repertoire/black/drill?mode=learn', headers: auth });
    const learnLines = learn.json().lines.map(sans);
    expect(learnLines.some((l: string) => l.endsWith('Bc4 Bc5'))).toBe(true);
    expect(learnLines.some((l: string) => l.includes('h6'))).toBe(false);

    const drill = await app.inject({ url: '/repertoire/black/drill?mode=fixes', headers: auth });
    expect(drill.json().lines.map(sans)).toEqual(['e4 e5 Nf3 Nc6 Bc4 Bc5']);
    const fixMove = drill.json().lines[0].moves.at(-1);
    expect(fixMove).toMatchObject({ status: 'new', habit: { san: 'h6' } });
    const answer = await app.inject({
      method: 'POST',
      url: '/repertoire/black/drill',
      headers: auth,
      payload: { position: fixMove.position, uci: 'f8c5', result: 'clean', timeMs: 900 },
    });
    expect(answer.json().grown).toBeNull();
    const after = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(after.json().fixes[0].drill).toBe('later');
    const again = await app.inject({ url: '/repertoire/black/drill?mode=fixes', headers: auth });
    expect(again.json().lines).toEqual([]);

    const chosen = await app.inject({
      method: 'POST',
      url: '/repertoire/black/lines',
      headers: auth,
      payload: { moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'], replace: true },
    });
    expect(chosen.statusCode).toBe(200);
    const dropped = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(dropped.json()).toEqual({ fixes: [] });

    await app.inject({
      method: 'POST',
      url: '/repertoire/black/lines',
      headers: auth,
      payload: { moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'], replace: true },
    });
    const taken = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(taken.json().fixes).toEqual([
      expect.objectContaining({ fix: { uci: 'f8c5', san: 'Bc5' }, drill: 'later' }),
    ]);

    const dismiss = (position: string, headers: Record<string, string> = auth) =>
      app.inject({
        method: 'DELETE',
        url: `/repertoire/black/fixes?${new URLSearchParams({ position })}`,
        headers,
      });
    const position = taken.json().fixes[0].position;
    expect((await dismiss(position, {})).statusCode).toBe(401);
    expect((await dismiss(position)).statusCode).toBe(204);
    expect((await dismiss(position)).statusCode).toBe(404);
    const gone = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(gone.json()).toEqual({ fixes: [] });

    const rebuilt = await app.inject({
      method: 'POST',
      url: '/repertoire/black/from-games',
      headers: auth,
    });
    expect(rebuilt.json().fixes).toBe(0);
    const still = await app.inject({ url: '/repertoire/black/fixes', headers: auth });
    expect(still.json()).toEqual({ fixes: [] });
  });

  it('loads a starter up to the given plies, once', async () => {
    const app = await setup();
    const post = (color: string, payload: object, headers: Record<string, string> = auth) =>
      app.inject({ method: 'POST', url: `/repertoire/${color}/starter`, headers, payload });
    expect((await post('white', { key: 'italian', depth: 4 }, {})).statusCode).toBe(401);
    expect((await post('black', { key: 'italian', depth: 4 })).statusCode).toBe(400);
    expect((await post('white', { key: 'italian', depth: 6 })).statusCode).toBe(400);
    expect((await post('white', { key: 'nope', depth: 4 })).statusCode).toBe(400);

    const expected = starterMoves(starterById('italian')!, 4).length;
    const first = await post('white', { key: 'italian', depth: 4 });
    expect(first.json()).toEqual({ added: expected, conflicts: 0 });
    expect((await post('white', { key: 'italian', depth: 4 })).json()).toEqual({
      added: 0,
      conflicts: 0,
    });
    const view = await app.inject({ url: '/repertoire/white', headers: auth });
    expect(view.json().moves).toHaveLength(expected);
  });

  it("grows a new player's starter once every own move passed its drill", async () => {
    for (const level of ['new', 'standard'] as const) {
      const app = await setup({ level });
      await app.inject({
        method: 'POST',
        url: '/repertoire/white/starter',
        headers: auth,
        payload: { key: 'italian', depth: 4 },
      });
      const own = starterMoves(starterById('italian')!, 4).filter((move) => move.own);
      const grown: unknown[] = [];
      for (const move of own) {
        const res = await app.inject({
          method: 'POST',
          url: '/repertoire/white/drill',
          headers: auth,
          payload: { position: move.position, uci: move.uci, result: 'clean', timeMs: 900 },
        });
        grown.push(res.json().grown);
      }
      const after = (await app.inject({ url: '/repertoire/white', headers: auth })).json().moves;
      if (level === 'new') {
        expect(grown.at(-1)).toBe(8);
        expect(grown.slice(0, -1).every((g) => g === null)).toBe(true);
        expect(after).toHaveLength(starterMoves(starterById('italian')!, 8).length);
      } else {
        expect(grown.every((g) => g === null)).toBe(true);
        expect(after).toHaveLength(starterMoves(starterById('italian')!, 4).length);
      }
    }
  });

  it('saves a drill answer when the starter growth fails', async () => {
    const repo = memoryRepertoire();
    let broken = false;
    let saved = 0;
    const app = await setup({
      level: 'new',
      repo: {
        ...repo,
        change: async (...args) => {
          if (broken) throw new Error('db down');
          return repo.change(...args);
        },
        review: async (...args) => {
          const ok = await repo.review(...args);
          if (ok) saved += 1;
          return ok;
        },
      },
    });
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, headers: auth, payload });
    await post('/repertoire/white/starter', { key: 'italian', depth: 4 });
    broken = true;
    const own = starterMoves(starterById('italian')!, 4).filter((move) => move.own);
    for (const move of own) {
      const res = await post('/repertoire/white/drill', {
        position: move.position,
        uci: move.uci,
        result: 'clean',
        timeMs: 900,
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().grown).toBeNull();
    }
    expect(saved).toBe(own.length);
  });

  it('reports a starter growth once when a deeper move clashes with one the player plays', async () => {
    const app = await setup({ level: 'new' });
    const post = (url: string, payload: object) =>
      app.inject({ method: 'POST', url, headers: auth, payload });
    await post('/repertoire/white/import', { pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 *' });
    await post('/repertoire/white/starter', { key: 'italian', depth: 4 });
    const own = starterMoves(starterById('italian')!, 4).filter((move) => move.own);
    const grown: unknown[] = [];
    for (const round of [1, 2]) {
      for (const move of own) {
        const res = await post('/repertoire/white/drill', {
          position: move.position,
          uci: move.uci,
          result: 'clean',
          timeMs: 900 + round,
        });
        grown.push(res.json().grown);
      }
    }
    expect(grown.filter((g) => g !== null)).toEqual([8]);
  });
});

describe('fix lines', () => {
  const habitGames = () =>
    Array.from({ length: 4 }, () => ({
      score: 0.5,
      playedAt: new Date('2026-12-01'),
      plies: openingPositions('1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 *').map((p) => ({
        ...p,
        drop: p.ply === 6 ? 6 : null,
        best: p.ply === 6 ? 'f8c5' : null,
      })),
    }));
  const coach = () => {
    const store = new MemoryStore();
    return new Coach({
      model: {
        complete: async () => ({
          text: 'Bc5 develops and eyes f2, where h6 did nothing.',
          inputTokens: 10,
          outputTokens: 10,
          refused: false,
        }),
      },
      budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
      cache: store,
      models: { fast: 'f', deep: 'd' },
    });
  };
  const engine: LineEngine = {
    lines: async () => [{ moves: ['c2c3', 'g8f6'], score: { cp: -20 } }],
  };
  const position = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq -';
  const url = (pos: string) =>
    `/repertoire/black/fixes/lines?lang=en&position=${encodeURIComponent(pos)}`;

  it('gives the engine line after a saved fix with the coach explanation', async () => {
    const app = await setup({ blackGames: habitGames(), coach: { service: coach(), engine } });
    await app.inject({ method: 'POST', url: '/repertoire/black/from-games', headers: auth });
    const response = await app.inject({ url: url(position), headers: auth });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      fen: `${position} 3 3`,
      lines: [
        {
          kind: 'engine',
          uci: ['f8c5', 'c2c3', 'g8f6'],
          san: ['Bc5', 'c3', 'Nf6'],
          games: null,
          share: null,
          text: 'Bc5 develops and eyes f2, where h6 did nothing.',
        },
      ],
    });
  });

  it('needs a player, a saved fix and an engine', async () => {
    const app = await setup({ blackGames: habitGames(), coach: { service: coach(), engine } });
    await app.inject({ method: 'POST', url: '/repertoire/black/from-games', headers: auth });
    expect((await app.inject({ url: url(position) })).statusCode).toBe(401);
    expect((await app.inject({ url: url(afterE4), headers: auth })).statusCode).toBe(404);
    expect(
      (await app.inject({ url: '/repertoire/black/fixes/lines', headers: auth })).statusCode,
    ).toBe(400);
    const without = await setup({ blackGames: habitGames() });
    expect((await without.inject({ url: url(position), headers: auth })).statusCode).toBe(503);
  });
});
