import type {
  LessonPositionRow,
  LessonProgressRow,
  LessonRepo,
  PlacementRepo,
  PlacementRow,
  VisionScoreRow,
} from '@sparring/db';
import {
  gradeTry,
  lessonById,
  placementResultOf,
  tryIndexes,
  type LearnSyncResult,
  type LearnView,
  type LessonAnswer,
  type TryStep,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { learnRoutes } from './routes.js';

const auth = { authorization: 'Bearer ana-token' };

function memoryLessons(): LessonRepo & { positionRows: Map<string, LessonPositionRow> } {
  const progress = new Map<string, LessonProgressRow>();
  const positionRows = new Map<string, LessonPositionRow>();
  const syncs = new Set<string>();
  return {
    positionRows,
    async claimSync(_, id) {
      if (syncs.has(id)) return false;
      syncs.add(id);
      return true;
    },
    async releaseSync(_, id) {
      syncs.delete(id);
    },
    progress: async () => [...progress.values()],
    positions: async (_, lessonId) =>
      [...positionRows.entries()].filter(([k]) => k.startsWith(`${lessonId}:`)).map(([, v]) => v),
    async record(_, lessonId, run) {
      const old = progress.get(lessonId);
      const row = {
        lessonId,
        best: Math.max(old?.best ?? 0, run.right),
        attempts: (old?.attempts ?? 0) + 1,
        passedAt: old?.passedAt ?? (run.passed ? new Date() : null),
      };
      progress.set(lessonId, row);
      for (const { idx, ...review } of run.positions) {
        const key = `${lessonId}:${idx}`;
        const timesSeen = (positionRows.get(key)?.timesSeen ?? 0) + 1;
        positionRows.set(key, { idx, ...review, timesSeen });
      }
      return row;
    },
  };
}

async function setup(placement: PlacementRow | null = null) {
  const players = memoryPlayerRepo();
  const ana = await players.createSparring('Ana', 'ana.k7');
  await players.addToken(ana!.id, hashToken('ana-token'));
  const repo = memoryLessons();
  const placements: PlacementRepo = { last: async () => placement, save: async () => placement! };
  const scores: VisionScoreRow[] = [];
  const vision = {
    scores: async () => scores,
    async record(_: string, game: string, score: number) {
      const row = { game, best: score, last: score, plays: 1 };
      scores.push(row);
      return row;
    },
  };
  const rebuilt: string[] = [];
  const queue = { down: false };
  const app = Fastify();
  await app.register(learnRoutes, {
    repo,
    placements,
    players,
    vision,
    jobs: {
      skills: async (playerId) => {
        if (queue.down) throw new Error('queue down');
        rebuilt.push(playerId);
      },
    },
    now: () => new Date('2026-12-06T12:00:00Z'),
  });
  const view = async () => (await app.inject({ url: '/learn', headers: auth })).json<LearnView>();
  const attempt = (id: string, answers: LessonAnswer[], syncId?: string) =>
    app.inject({
      method: 'POST',
      url: `/learn/lessons/${id}/attempt`,
      headers: auth,
      payload: { answers, ms: 30_000, syncId },
    });
  const sync = (payload: object, headers: Record<string, string> = auth) =>
    app.inject({ method: 'POST', url: '/learn/sync', headers, payload });
  return { app, repo, vision, scores, view, attempt, sync, rebuilt, queue, playerId: ana!.id };
}

function answers(id: string, wrong = 0): LessonAnswer[] {
  const lesson = lessonById(id)!;
  return tryIndexes(lesson).map((idx, i) => {
    const step = lesson.steps[idx] as TryStep;
    const uci = new Chess(step.fen)
      .moves({ verbose: true })
      .map((m) => m.from + m.to + (m.promotion ?? ''))
      .find((m) => (gradeTry(step, m).kind === 'right') === i >= wrong)!;
    return { idx, uci, hints: 0 };
  });
}

describe('learn routes', () => {
  it('needs a player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/learn' })).statusCode).toBe(401);
    const post = await app.inject({
      method: 'POST',
      url: '/learn/lessons/pin/attempt',
      payload: { answers: [], ms: 0 },
    });
    expect(post.statusCode).toBe(401);
  });

  it('starts at the pieces without a placement, and at its unit with one', async () => {
    const fresh = await (await setup()).view();
    expect(fresh).toMatchObject({ startUnit: 'pieces', next: 'rook-and-bishop' });
    expect(fresh.units.map((u) => u.status).slice(0, 2)).toEqual(['open', 'locked']);
    expect(fresh.units[0]!.lessons[0]).toEqual({
      id: 'rook-and-bishop',
      kind: 'lesson',
      status: 'open',
      best: null,
      total: 2,
    });

    const placed = await setup({
      version: 1,
      result: placementResultOf(4),
      finishedAt: new Date('2026-12-06T10:00:00Z'),
    });
    const view = await placed.view();
    expect(view).toMatchObject({ startUnit: 'mate-patterns', next: 'back-rank' });
    expect(view.units.map((u) => u.status).slice(0, 4)).toEqual(['open', 'open', 'open', 'locked']);
  });

  it('keeps a lesson run when the skill map cannot be queued', async () => {
    const { attempt, queue, view } = await setup();
    queue.down = true;
    const res = await attempt('pieces-drills', answers('pieces-drills'));
    expect(res.statusCode).toBe(200);
    expect((await view()).units[0]!.lessons.find((l) => l.id === 'pieces-drills')?.best).not.toBe(
      null,
    );
  });

  it('opens the next unit when the drills pass, and keeps the best run', async () => {
    const { view, attempt, repo, rebuilt, playerId } = await setup();
    const failed = await attempt('pieces-drills', answers('pieces-drills', 2));
    expect(failed.json()).toEqual({ right: 3, total: 5, passed: false, status: 'open' });
    expect((await view()).units[1]!.status).toBe('locked');

    const passed = await attempt('pieces-drills', answers('pieces-drills', 1));
    expect(passed.json()).toEqual({ right: 4, total: 5, passed: true, status: 'passed' });
    const after = await view();
    expect(after.units[0]!.status).toBe('passed');
    expect(after.units[1]!.status).toBe('open');
    expect(after.next).toBe('check');
    expect(after.units[0]!.lessons.at(-1)).toMatchObject({ best: 4, status: 'passed' });

    const first = repo.positionRows.get('pieces-drills:0')!;
    expect(first).toMatchObject({ timesSeen: 2, status: 'new' });
    expect(repo.positionRows.get('pieces-drills:4')).toMatchObject({
      timesSeen: 2,
      status: 'improving',
      timesFixed: 2,
    });
    expect(rebuilt).toEqual([playerId, playerId]);
  });

  it('refuses unknown, locked and broken attempts', async () => {
    const { attempt } = await setup();
    expect((await attempt('nope', [])).statusCode).toBe(404);
    expect((await attempt('pin', answers('pin'))).statusCode).toBe(409);
    expect((await attempt('pieces-drills', answers('pieces-drills').slice(1))).statusCode).toBe(
      400,
    );
  });

  it('records runs finished offline in order, skipping the ones it cannot take', async () => {
    const { view, sync, scores, repo } = await setup();
    const at = '2026-12-05T09:00:00Z';
    const run = (id: string, wrong = 0) => ({ id, answers: answers(id, wrong), ms: 20_000, at });
    expect((await sync({}, {})).statusCode).toBe(401);
    expect((await sync({ lessons: [{ id: 'pin' }] })).statusCode).toBe(400);

    const response = await sync({
      lessons: [
        { id: 'nope', answers: [], ms: 0, at },
        run('check'),
        run('pieces-drills', 1),
        run('check'),
        { ...run('pieces-drills'), answers: [] },
      ],
      vision: [
        { game: 'find-square', score: 14, ms: 30_000, at },
        { game: 'find-square', score: 179, ms: 30_000, at },
      ],
    });
    expect(response.json<LearnSyncResult>()).toEqual({ lessons: 2, vision: 1 });
    expect(scores).toEqual([{ game: 'find-square', best: 14, last: 14, plays: 1 }]);
    const after = await view();
    expect(after.units[1]!.status).toBe('open');
    expect(after.units[1]!.lessons.find((l) => l.id === 'check')).toMatchObject({
      status: 'passed',
    });
    // Scheduled from when it was played, not from when it arrived.
    const due = repo.positionRows.get('pieces-drills:0')!.nextDueAt!;
    expect(due.getTime()).toBeLessThan(new Date('2026-12-06T12:00:00Z').getTime());
  });

  it('takes a resent run once, by its sync id', async () => {
    const { view, sync, scores } = await setup();
    const at = '2026-12-05T09:00:00Z';
    const queue = {
      lessons: [
        {
          id: 'rook-and-bishop',
          answers: answers('rook-and-bishop'),
          ms: 20_000,
          at,
          syncId: SYNC_IDS[0],
        },
        {
          id: 'rook-and-bishop',
          answers: answers('rook-and-bishop'),
          ms: 20_000,
          at,
          syncId: SYNC_IDS[0],
        },
      ],
      vision: [{ game: 'find-square', score: 14, ms: 30_000, at, syncId: SYNC_IDS[1] }],
    };
    expect((await sync(queue)).json<LearnSyncResult>()).toEqual({ lessons: 1, vision: 1 });
    expect((await sync(queue)).json<LearnSyncResult>()).toEqual({ lessons: 0, vision: 0 });
    expect(scores).toHaveLength(1);
    expect((await view()).units[0]!.lessons[0]).toMatchObject({ status: 'passed' });
  });

  it('records a run sent live and again from the queue once', async () => {
    const { attempt, sync, repo, playerId } = await setup();
    const run = answers('rook-and-bishop');
    expect((await attempt('rook-and-bishop', run, SYNC_IDS[0])).json()).toMatchObject({
      passed: true,
    });
    expect((await attempt('rook-and-bishop', run, SYNC_IDS[0])).json()).toMatchObject({
      passed: true,
      status: 'passed',
    });
    const at = '2026-12-05T09:00:00Z';
    const queued = { id: 'rook-and-bishop', answers: run, ms: 20_000, at, syncId: SYNC_IDS[0] };
    expect((await sync({ lessons: [queued] })).json<LearnSyncResult>()).toEqual({
      lessons: 0,
      vision: 0,
    });
    expect(await repo.progress(playerId)).toMatchObject([{ attempts: 1 }]);
  });

  it('takes a resent run whose recording failed', async () => {
    const { repo, vision, sync, scores, view } = await setup();
    const at = '2026-12-05T09:00:00Z';
    const queue = {
      lessons: [
        {
          id: 'rook-and-bishop',
          answers: answers('rook-and-bishop'),
          ms: 20_000,
          at,
          syncId: SYNC_IDS[0],
        },
      ],
      vision: [{ game: 'find-square', score: 14, ms: 30_000, at, syncId: SYNC_IDS[1] }],
    };
    vi.spyOn(repo, 'record').mockRejectedValueOnce(new Error('database down'));
    expect((await sync(queue)).statusCode).toBe(500);
    vi.spyOn(vision, 'record').mockRejectedValueOnce(new Error('database down'));
    expect((await sync(queue)).statusCode).toBe(500);
    expect((await sync(queue)).json<LearnSyncResult>()).toEqual({ lessons: 0, vision: 1 });
    expect(scores).toHaveLength(1);
    expect((await view()).units[0]!.lessons[0]).toMatchObject({ status: 'passed' });
  });
});

const SYNC_IDS = ['3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e', '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d'];
