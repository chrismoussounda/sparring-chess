import type { LessonRepo, LessonPositionRow, PlacementRepo, PlayerRepo } from '@sparring/db';
import {
  LESSON_UNITS,
  LESSONS,
  lessonAttemptSchema,
  lessonById,
  lessonStatuses,
  nextLesson,
  schedulePuzzle,
  scoreLesson,
  tryIndexes,
  unitStatus,
  type LearnView,
  type LessonAttemptResult,
  type LessonProgress,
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
  now?: () => Date;
}

const lessonParams = z.object({ id: z.string().max(64) });

const UNSEEN = { status: 'new', timesSeen: 0, timesFixed: 0, card: null, nextDueAt: null } as const;

export const learnRoutes: FastifyPluginAsync<LearnDeps> = async (
  app,
  { repo, placements, players, now = () => new Date() },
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
    return { rows, start, statuses: lessonStatuses(LESSONS, progress, start) };
  }

  app.get('/learn', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const { rows, start, statuses: byId } = await statuses(playerId);
    const best = new Map(rows.map((r) => [r.lessonId, r.best]));
    const view: LearnView = {
      startUnit: start,
      next: nextLesson(LESSONS, byId, start),
      units: LESSON_UNITS.map((unit) => ({
        unit,
        status: unitStatus(unit, LESSONS, byId),
        lessons: LESSONS.filter((l) => l.unit === unit).map((l) => ({
          id: l.id,
          kind: l.kind,
          status: byId.get(l.id) ?? 'locked',
          best: best.get(l.id) ?? null,
          total: tryIndexes(l).length,
        })),
      })),
    };
    return view;
  });

  app.post('/learn/lessons/:id/attempt', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const params = lessonParams.safeParse(request.params);
    const lesson = params.success ? lessonById(params.data.id) : undefined;
    if (!lesson) return reply.code(404).send({ error: 'unknown lesson' });
    const input = lessonAttemptSchema.safeParse(request.body);
    const score = input.success ? scoreLesson(lesson, input.data.answers) : null;
    if (!score) return reply.code(400).send({ error: 'invalid answers' });
    if ((await statuses(playerId)).statuses.get(lesson.id) === 'locked') {
      return reply.code(409).send({ error: 'this lesson is locked' });
    }

    const seen = new Map<number, LessonPositionRow>(
      (await repo.positions(playerId, lesson.id)).map((p) => [p.idx, p]),
    );
    const at = now();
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

    const result: LessonAttemptResult = {
      right: score.right,
      total: score.total,
      passed: score.passed,
      status: (await statuses(playerId)).statuses.get(lesson.id) ?? 'locked',
    };
    return result;
  });
};
