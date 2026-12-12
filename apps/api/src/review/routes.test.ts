import type { OpeningFixRow, RepertoireCardRow, ReviewDueRow, ReviewRepo } from '@sparring/db';
import { ENDGAME_LESSONS, LESSONS, tryIndexes, type ReviewDueView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import type { DrillMovesRepo } from '../repertoire/drillMoves.js';
import { REVIEW_CONTENT, reviewRoutes } from './routes.js';

const auth = { authorization: 'Bearer ana-token' };
const now = new Date('2026-12-07T12:00:00Z');
const at = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const FEN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const lesson = LESSONS[0]!;
const tryIdx = tryIndexes(lesson)[0]!;
const endgame = ENDGAME_LESSONS[0]!;

const rows: ReviewDueRow[] = [
  {
    source: 'opening',
    id: 'black:4k3/8/8/8/8/8/4P3/4K3 b - -:e8d8',
    fen: '4k3/8/8/8/8/8/4P3/4K3 b - -',
    dueAt: at(9),
  },
  { source: 'lesson', id: `${lesson.id}:${tryIdx}`, fen: null, dueAt: at(8) },
  { source: 'lesson', id: 'gone-lesson:0', fen: null, dueAt: at(7) },
  { source: 'endgame', id: `lesson:${endgame.id}`, fen: null, dueAt: at(6) },
  { source: 'mistake', id: '00000000-0000-4000-8000-000000000001', fen: FEN, dueAt: at(5) },
];

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const card = (hours: number) => ({ due: at(hours).toISOString() });

/** White's due 1.e4 is a habit whose fix 1.d4 is due later: the queue lists the fix. */
const repertoire: DrillMovesRepo = {
  moves: async (_, color) =>
    color === 'white'
      ? [
          {
            position: START,
            uci: 'e2e4',
            san: 'e4',
            own: true,
            card: card(10),
          } as RepertoireCardRow,
        ]
      : [],
  fixes: async (_, color) =>
    color === 'white'
      ? [
          {
            position: START,
            line: [],
            habit: { uci: 'e2e4', san: 'e4' },
            fix: { uci: 'd2d4', san: 'd4' },
            card: card(3),
            createdAt: at(20),
          } as OpeningFixRow,
        ]
      : [],
};

async function setup() {
  const players = memoryPlayerRepo();
  const ana = await players.createSparring('Ana', 'ana.k7');
  await players.addToken(ana!.id, hashToken('ana-token'));
  const calls: { limit: number; now: Date }[] = [];
  const repo: ReviewRepo = {
    async due(playerId, when, limit, content) {
      expect(playerId).toBe(ana!.id);
      expect(content).toEqual({
        ...REVIEW_CONTENT,
        openings: [{ color: 'white', position: START, uci: 'd2d4', due: at(3) }],
      });
      calls.push({ limit, now: when });
      return rows.slice(0, limit);
    },
    count: async () => rows.length,
  };
  const app = Fastify();
  await app.register(reviewRoutes, { repo, players, repertoire, now: () => now });
  return { app, calls };
}

describe('review routes', () => {
  it('reviews only lesson positions and endgame lessons the content still has', () => {
    expect(REVIEW_CONTENT.lessonPositions).toContain(`${lesson.id}:${tryIdx}`);
    expect(REVIEW_CONTENT.lessonPositions).not.toContain(`${lesson.id}:0`);
    expect(REVIEW_CONTENT.endgameLessons).toContain(endgame.id);
  });

  it('lists due cards with their position and where they are trained', async () => {
    const { app, calls } = await setup();
    const res = await app.inject({ url: '/review/due', headers: auth });
    expect(res.statusCode).toBe(200);
    const { items } = res.json<ReviewDueView>();
    expect(calls).toEqual([{ limit: 20, now }]);
    expect(items).toEqual([
      {
        source: 'opening',
        id: rows[0]!.id,
        fen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 1',
        color: 'black',
        dueAt: at(9).toISOString(),
      },
      {
        source: 'lesson',
        id: rows[1]!.id,
        fen: lesson.steps[tryIdx]!.fen,
        lessonId: lesson.id,
        dueAt: at(8).toISOString(),
      },
      {
        source: 'endgame',
        id: rows[3]!.id,
        fen: endgame.fen,
        lessonId: endgame.id,
        dueAt: at(6).toISOString(),
      },
      { source: 'mistake', id: rows[4]!.id, fen: FEN, dueAt: at(5).toISOString() },
    ]);
  });

  it('takes a limit and refuses a bad one', async () => {
    const { app, calls } = await setup();
    expect((await app.inject({ url: '/review/due?limit=2', headers: auth })).statusCode).toBe(200);
    expect(calls[0]!.limit).toBe(2);
    expect((await app.inject({ url: '/review/due?limit=0', headers: auth })).statusCode).toBe(400);
    expect((await app.inject({ url: '/review/due?limit=99', headers: auth })).statusCode).toBe(400);
  });

  it('counts the due cards', async () => {
    const { app } = await setup();
    const res = await app.inject({ url: '/review/count', headers: auth });
    expect(res.json()).toEqual({ count: 5 });
  });

  it('needs a player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/review/due' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/review/count' })).statusCode).toBe(401);
  });
});
