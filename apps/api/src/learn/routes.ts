import type {
  LessonRepo,
  LessonPositionRow,
  PlacementRepo,
  PlayerRepo,
  VisionRepo,
} from '@sparring/db';
import {
  LESSONS,
  learnSyncSchema,
  lessonAttemptSchema,
  learnView,
  lessonById,
  lessonStatuses,
  plausibleVisionScore,
  schedulePuzzle,
  scoreLesson,
  type Lesson,
  type LearnSyncResult,
  type LessonAttemptResult,
  type LessonProgress,
  type LessonScore,
  type LessonUnit,
  type PlacementResult,
  type SrsCard,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';

export interface LearnDeps {
  repo: LessonRepo;
  placements: PlacementRepo;
  players: PlayerRepo;
  vision: VisionRepo;
  jobs?: { skills(playerId: string): Promise<void> };
  now?: () => Date;
}

const lessonParams = z.object({ id: z.string().max(64) });

// A queued run older than this is scheduled as if played this long ago.
const MAX_SYNC_AGE_MS = 30 * 24 * 3_600_000;

const UNSEEN = { status: 'new', timesSeen: 0, timesFixed: 0, card: null, nextDueAt: null } as const;

export const learnRoutes: FastifyPluginAsync<LearnDeps> = async (
  app,
  { repo, placements, players, vision, jobs, now = () => new Date() },
) => {
  async function startUnit(playerId: string): Promise<LessonUnit> {
    const last = await placements.last(playerId);
    return (last?.result as PlacementResult | undefined)?.startUnit ?? 'pieces';
  }

  async function statuses(playerId: string) {
    const [rows, start] = await Promise.all([repo.progress(playerId), startUnit(playerId)]);
    const progress: LessonProgress[] = rows.map((r) => ({
      lessonId: r.lessonId,
      passed: !!r.passedAt,
    }));
    return lessonStatuses(LESSONS, progress, start);
  }

  async function record(playerId: string, lesson: Lesson, score: LessonScore, at: Date) {
    const seen = new Map<number, LessonPositionRow>(
      (await repo.positions(playerId, lesson.id)).map((p) => [p.idx, p]),
    );
    const positions = score.answers.map((answer) => {
      const state = seen.get(answer.idx) ?? UNSEEN;
      const next = schedulePuzzle(
        { ...state, card: state.card as SrsCard | null },
        answer.right,
        at,
        answer.hints,
      );
      return { idx: answer.idx, ...next };
    });
    await repo.record(playerId, lesson.id, { right: score.right, passed: score.passed, positions });
    // The lesson is saved: a skill map not queued must not report it failed.
    await jobs
      ?.skills(playerId)
      .catch((err: unknown) => app.log.warn({ err }, 'skill map not queued'));
  }

  app.get('/learn', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const [rows, start] = await Promise.all([repo.progress(playerId), startUnit(playerId)]);
    return learnView(
      rows.map((r) => ({ lessonId: r.lessonId, passed: !!r.passedAt, best: r.best })),
      start,
    );
  });

  // Taken before it is recorded, so a run sent twice (a lost answer, a resent queue) counts once.
  const once = async (
    playerId: string,
    syncId: string | undefined,
    save: () => Promise<unknown>,
  ) => {
    if (syncId && !(await repo.claimSync(playerId, syncId))) return false;
    try {
      await save();
    } catch (err) {
      if (syncId) await repo.releaseSync(playerId, syncId);
      throw err;
    }
    return true;
  };

  app.post('/learn/lessons/:id/attempt', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const params = lessonParams.safeParse(request.params);
    const lesson = params.success ? lessonById(params.data.id) : undefined;
    if (!lesson) return reply.code(404).send({ error: 'unknown lesson' });
    const input = lessonAttemptSchema.safeParse(request.body);
    const score = input.success ? scoreLesson(lesson, input.data.answers) : null;
    if (!input.success || !score) return reply.code(400).send({ error: 'invalid answers' });
    if ((await statuses(playerId)).get(lesson.id) === 'locked') {
      return reply.code(409).send({ error: 'this lesson is locked' });
    }

    await once(playerId, input.data.syncId, () => record(playerId, lesson, score, now()));

    const result: LessonAttemptResult = {
      right: score.right,
      total: score.total,
      passed: score.passed,
      status: (await statuses(playerId)).get(lesson.id) ?? 'locked',
    };
    return result;
  });

  // Runs finished offline, in the order they were played; a locked or broken one is skipped.
  app.post('/learn/sync', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const input = learnSyncSchema.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: 'invalid sync' });
    const end = now().getTime();
    const when = (at: string) =>
      new Date(Math.min(end, Math.max(end - MAX_SYNC_AGE_MS, Date.parse(at))));
    const result: LearnSyncResult = { lessons: 0, vision: 0 };
    const { lessons, vision: plays } = input.data;
    for (const run of lessons) {
      const lesson = lessonById(run.id);
      const score = lesson ? scoreLesson(lesson, run.answers) : null;
      if (!lesson || !score) continue;
      if ((await statuses(playerId)).get(lesson.id) === 'locked') continue;
      const save = () => record(playerId, lesson, score, when(run.at));
      if (await once(playerId, run.syncId, save)) result.lessons++;
    }
    for (const play of plays) {
      if (!plausibleVisionScore(play.game, play.score)) continue;
      const save = () => vision.record(playerId, play.game, play.score);
      if (await once(playerId, play.syncId, save)) result.vision++;
    }
    return result;
  });
};
