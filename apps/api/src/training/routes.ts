import type {
  EndgameRepo,
  GameRepo,
  LessonRepo,
  PlacementRepo,
  PlayerRepo,
  RepertoireRepo,
  TrainingRepo,
  VisionRepo,
} from '@sparring/db';
import {
  addDays,
  buildPlan,
  dayStart,
  drillCounts,
  ENDGAME_LESSONS,
  isVisionGame,
  learnView,
  lessonById,
  localDay,
  NO_ACTIVITY,
  PLAN_GAME_MIN_PLIES,
  planItemSchema,
  planProgress,
  planQuerySchema,
  STREAK_HISTORY_DAYS,
  streakOf,
  themeWeights,
  trainingItems,
  trainingSettingsSchema,
  type DailyPlanView,
  type PlacementResult,
  type PlanInputs,
  type PlanItem,
  type PlayerProfile,
  type SrsCard,
  type TrainingDay,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';

export interface TrainingDeps {
  repo: TrainingRepo;
  players: PlayerRepo;
  games: Pick<GameRepo, 'puzzlesWaiting' | 'profile'>;
  repertoire: Pick<RepertoireRepo, 'moves'>;
  endgames: Pick<EndgameRepo, 'lessons' | 'waiting'>;
  lessons: Pick<LessonRepo, 'progress'>;
  placements: Pick<PlacementRepo, 'last'>;
  vision: Pick<VisionRepo, 'scores'>;
  now?: () => Date;
}

const planSchema = planItemSchema.array();
const idSchema = z.object({ id: z.uuid() });

export const trainingRoutes: FastifyPluginAsync<TrainingDeps> = async (app, deps) => {
  const { repo, players, games, repertoire, endgames, lessons, placements, vision } = deps;
  const now = deps.now ?? (() => new Date());

  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const playerId = await editorOf(players, request);
    if (!playerId) await reply.code(401).send({ error: 'this device has no player' });
    return playerId;
  }

  async function newPlayerInputs(playerId: string): Promise<PlanInputs['newPlayer']> {
    const player = await players.findById(playerId);
    if (player?.level !== 'new') return undefined;
    const [progress, placement, scores] = await Promise.all([
      lessons.progress(playerId),
      placements.last(playerId),
      vision.scores(playerId),
    ]);
    const startUnit = (placement?.result as PlacementResult | undefined)?.startUnit ?? 'pieces';
    const records = progress.map((r) => ({
      lessonId: r.lessonId,
      passed: !!r.passedAt,
      best: r.best,
    }));
    const next = learnView(records, startUnit).next;
    const lesson = next ? lessonById(next) : undefined;
    return {
      nextLesson: lesson ? { id: lesson.id, title: lesson.title } : null,
      visionPlays: Object.fromEntries(
        scores.filter((s) => isVisionGame(s.game)).map((s) => [s.game, s.plays]),
      ),
    };
  }

  async function newPlan(playerId: string, at: Date): Promise<PlanItem[]> {
    const drill = async (color: 'white' | 'black') =>
      drillCounts(
        (await repertoire.moves(playerId, color)).map((m) => ({
          ...m,
          card: (m.card as SrsCard | null) ?? null,
        })),
        at,
      );
    const [white, black, waiting, profile, reviewGame, endgamesWaiting, endgameLessons, newPlayer] =
      await Promise.all([
        drill('white'),
        drill('black'),
        games.puzzlesWaiting(playerId, at),
        games.profile(playerId) as Promise<PlayerProfile | null>,
        repo.newestUnreviewed(playerId),
        endgames.waiting(playerId, at),
        endgames.lessons(playerId),
        newPlayerInputs(playerId),
      ]);
    const completed = new Set(endgameLessons.filter((l) => l.completedAt).map((l) => l.lessonId));
    const weakest = themeWeights(profile?.weaknesses ?? []).sort((a, b) => b.weight - a.weight)[0];
    return buildPlan({
      drill: { white, black },
      mistakesDue: waiting.review,
      endgames: {
        waiting: endgamesWaiting.due + endgamesWaiting.unseen,
        lessonsLeft: ENDGAME_LESSONS.filter((l) => !completed.has(l.id)).length,
      },
      weakestTheme: weakest?.theme ?? null,
      reviewGame,
      newPlayer,
    });
  }

  /** Rebuilds the days from the last one stored, which may have been saved before it ended. */
  async function trainingDays(
    playerId: string,
    today: string,
    todayPlan: PlanItem[],
    timeZone: string,
  ) {
    const stored = await repo.days(playerId);
    const first = await repo.firstActivity(playerId);
    const earliest = addDays(today, -STREAK_HISTORY_DAYS);
    let from = stored.at(-1)?.day ?? (first ? localDay(first, timeZone) : today);
    if (from < earliest) from = earliest;
    if (from > today) from = today;
    const [activity, plans] = await Promise.all([
      repo.activity(playerId, {
        from: dayStart(from, timeZone),
        to: dayStart(addDays(today, 1), timeZone),
        timeZone,
        minPlies: PLAN_GAME_MIN_PLIES,
      }),
      repo.plansSince(playerId, from),
    ]);
    const planOf = new Map(plans.map((p) => [p.day, planSchema.safeParse(p.items).data]));
    const rebuilt: TrainingDay[] = [];
    for (let day = from; day <= today; day = addDays(day, 1)) {
      const done = activity.get(day) ?? NO_ACTIVITY;
      const plan = day === today ? todayPlan : planOf.get(day);
      rebuilt.push({
        day,
        items: trainingItems(done),
        planDone: !!plan && planProgress(plan, done).every((item) => item.done),
      });
    }
    await repo.saveDays(playerId, rebuilt);
    return {
      days: [...stored.filter((d) => d.day < from), ...rebuilt],
      today: activity.get(today) ?? NO_ACTIVITY,
    };
  }

  app.get('/training/plan', async (request, reply) => {
    const query = planQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid time zone' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const timeZone = query.data.tz;
    const settings = await repo.settings(playerId);
    if (settings.timeZone !== timeZone) await repo.setTimeZone(playerId, timeZone);

    const at = now();
    const day = localDay(at, timeZone);
    const saved = planSchema.safeParse(await repo.plan(playerId, day)).data;
    let plan =
      saved ?? planSchema.parse(await repo.savePlan(playerId, day, await newPlan(playerId, at)));
    const history = await trainingDays(playerId, day, plan, timeZone);
    let items = planProgress(plan, history.today);
    // A plan nobody has started yet follows the games analysed since it was built: a new player's
    // first plan is asked for before their first analysis ends.
    if (saved && items.every((item) => item.progress === 0)) {
      const rebuilt = await newPlan(playerId, at);
      if (JSON.stringify(rebuilt) !== JSON.stringify(plan)) {
        await repo.replacePlan(playerId, day, rebuilt);
        plan = rebuilt;
        items = planProgress(plan, history.today);
      }
    }
    const response: DailyPlanView = {
      day,
      items,
      done: items.every((item) => item.done),
      streak: streakOf(history.days, settings.streakRule, day),
    };
    return response;
  });

  app.patch('/training/settings', async (request, reply) => {
    const body = trainingSettingsSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid settings' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    await repo.setStreakRule(playerId, body.data.streakRule);
    return body.data;
  });

  app.post('/games/:id/reviewed', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'invalid game' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    if (!(await repo.markReviewed(playerId, params.data.id))) {
      return reply.code(404).send({ error: 'unknown game' });
    }
    return reply.code(204).send();
  });
};
