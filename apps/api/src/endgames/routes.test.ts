import type {
  EndgameAttempt,
  EndgameLessonRow,
  EndgameMistakeRow,
  EndgameRepo,
} from '@sparring/db';
import { ENDGAME_LESSONS, type EndgamesView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { endgamesRoutes } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };
const NOW = new Date('2026-12-03T12:00:00Z');
const MISTAKE_ID = '6f1c2b0e-8f4a-4c3e-9d2a-1b2c3d4e5f60';

async function setup() {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const lessons: (EndgameLessonRow & { playerId: string })[] = [
    {
      playerId: bob.id,
      lessonId: 'queen-mate',
      status: 'improving',
      timesSeen: 1,
      timesFixed: 1,
      card: null,
      nextDueAt: new Date('2026-12-01T00:00:00Z'),
      completedAt: new Date('2026-11-30T00:00:00Z'),
    },
  ];
  const mistake: EndgameMistakeRow = {
    id: MISTAKE_ID,
    gameId: 'g1',
    ply: 80,
    fen: '7k/7P/6P1/6K1/8/8/8/8 w - - 0 41',
    played: 'g5f6',
    best: 'g5h5',
    before: 'win',
    after: 'draw',
    pieces: 4,
    white: 'bob',
    black: 'alice',
    myColor: 'white',
    playedAt: new Date('2026-11-20T10:00:00Z'),
    status: 'new',
    timesSeen: 0,
    timesFixed: 0,
    card: null,
    nextDueAt: null,
  };
  const recorded: { kind: string; id: string; attempt: EndgameAttempt }[] = [];
  const repo: EndgameRepo = {
    lessons: async (playerId) => lessons.filter((l) => l.playerId === playerId),
    lesson: async (playerId, id) =>
      lessons.find((l) => l.playerId === playerId && l.lessonId === id) ?? null,
    recordLesson: async (_playerId, id, attempt) => {
      recorded.push({ kind: 'lesson', id, attempt });
    },
    mistakes: async (playerId) => (playerId === bob.id ? [mistake] : []),
    mistake: async (playerId, id) => (playerId === bob.id && id === MISTAKE_ID ? mistake : null),
    recordMistake: async (_playerId, id, attempt) => {
      recorded.push({ kind: 'mistake', id, attempt });
    },
    waiting: async () => ({ due: 1, unseen: 1 }),
  };
  const app = Fastify();
  await app.register(endgamesRoutes, { repo, players, now: () => NOW });
  return { app, recorded };
}

describe('endgames routes', () => {
  it('lists every lesson with its review state and the own endgames', async () => {
    const { app } = await setup();
    const res = await app.inject({ url: '/endgames', headers: auth });
    expect(res.statusCode).toBe(200);
    const view = res.json<EndgamesView>();
    expect(view.lessons.map((l) => l.id)).toEqual(ENDGAME_LESSONS.map((l) => l.id));
    expect(view.lessons[0]).toEqual({
      id: 'queen-mate',
      completed: true,
      status: 'improving',
      timesSeen: 1,
      timesFixed: 1,
      nextDueAt: '2026-12-01T00:00:00.000Z',
      due: true,
    });
    expect(view.lessons[1]).toMatchObject({ completed: false, status: 'new', due: false });
    expect(view.own).toEqual([
      expect.objectContaining({ id: MISTAKE_ID, opponent: 'alice', due: false, before: 'win' }),
    ]);
    expect(view.waiting).toEqual({ due: 1, unseen: 1 });
  });

  it('grades lesson and own-endgame attempts with the puzzle schedule', async () => {
    const { app, recorded } = await setup();
    const lesson = await app.inject({
      method: 'POST',
      url: '/endgames/lessons/rook-mate/attempt',
      headers: auth,
      payload: { success: true, timeMs: 30_000 },
    });
    expect(lesson.statusCode).toBe(200);
    expect(lesson.json()).toMatchObject({ status: 'improving', timesFixed: 1 });
    expect(new Date(lesson.json().nextDueAt).getTime()).toBeGreaterThan(NOW.getTime());

    const own = await app.inject({
      method: 'POST',
      url: `/endgames/mistakes/${MISTAKE_ID}/attempt`,
      headers: auth,
      payload: { success: false, timeMs: 5000, hints: 1 },
    });
    expect(own.statusCode).toBe(200);
    expect(own.json()).toMatchObject({ status: 'new', timesFixed: 0 });
    expect(recorded.map((r) => [r.kind, r.id, r.attempt.success, r.attempt.hints])).toEqual([
      ['lesson', 'rook-mate', true, 0],
      ['mistake', MISTAKE_ID, false, 1],
    ]);
    expect(recorded[0]!.attempt.card).toBeTruthy();
  });

  it('refuses unknown lessons, endgames, bad attempts and devices without a player', async () => {
    const { app, recorded } = await setup();
    const post = (url: string, payload: unknown, headers: Record<string, string> = auth) =>
      app.inject({ method: 'POST', url, headers, payload: payload as object });
    const ok = { success: true, timeMs: 1000 };
    expect((await post('/endgames/lessons/nope/attempt', ok)).statusCode).toBe(404);
    expect((await post('/endgames/mistakes/nope/attempt', ok)).statusCode).toBe(404);
    const other = '00000000-0000-4000-8000-000000000000';
    expect((await post(`/endgames/mistakes/${other}/attempt`, ok)).statusCode).toBe(404);
    expect((await post('/endgames/lessons/rook-mate/attempt', { success: 'yes' })).statusCode).toBe(
      400,
    );
    expect((await post('/endgames/lessons/rook-mate/attempt', ok, {})).statusCode).toBe(401);
    expect((await app.inject({ url: '/endgames' })).statusCode).toBe(401);
    expect(recorded).toHaveLength(0);
  });
});
