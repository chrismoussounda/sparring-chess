import type { GameRepo, GoalRepo, GoalRow, PlayerRepo, TrainingRepo } from '@sparring/db';
import {
  ACCURACY_GAMES,
  ACHIEVED_SHOWN_DAYS,
  addDays,
  dayStart,
  goalInputSchema,
  goalProgress,
  localDay,
  MAX_ACTIVE_GOALS,
  recentAccuracy,
  suggestGoals,
  themeWeights,
  weekOf,
  type GoalMetrics,
  type GoalParams,
  type GoalsResponse,
  type GoalView,
  type PlayerProfile,
  type PuzzleTheme,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';

export interface GoalDeps {
  repo: GoalRepo;
  players: PlayerRepo;
  training: Pick<TrainingRepo, 'settings'>;
  games: Pick<GameRepo, 'profile'>;
  now?: () => Date;
}

const idSchema = z.object({ id: z.uuid() });
const DAY_MS = 86_400_000;
/** A new player's theme before any game shows a weakness: the first puzzles the lessons lead to. */
const FIRST_THEME: PuzzleTheme = 'mateIn1';

const weakestTheme = (profile: PlayerProfile | null) =>
  themeWeights(profile?.weaknesses ?? []).sort((a, b) => b.weight - a.weight)[0]?.theme;

export const goalRoutes: FastifyPluginAsync<GoalDeps> = async (app, deps) => {
  const { repo, players, training, games } = deps;
  const now = deps.now ?? (() => new Date());

  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const playerId = await editorOf(players, request);
    if (!playerId) await reply.code(401).send({ error: 'this device has no player' });
    return playerId;
  }

  async function weekStarts(playerId: string, at: Date) {
    const timeZone = (await training.settings(playerId)).timeZone ?? 'UTC';
    const monday = weekOf(localDay(at, timeZone));
    return {
      thisWeek: dayStart(monday, timeZone),
      lastWeek: dayStart(addDays(monday, -7), timeZone),
    };
  }

  async function metricsOf(playerId: string, goal: GoalRow, at: Date): Promise<GoalMetrics> {
    const params = goal.params as GoalParams;
    const metrics: GoalMetrics = {
      rating: null,
      cleanGames: 0,
      puzzlesThisWeek: 0,
      accuracies: [],
      fixed: 0,
      gamesPlayed: 0,
      themePuzzles: 0,
      lessonsPassed: 0,
      adaptiveRating: null,
    };
    switch (goal.kind) {
      case 'rating':
        metrics.rating =
          (await repo.ratings(playerId)).find(
            (r) =>
              r.timeClass === params.timeClass && (!params.source || r.source === params.source),
          )?.rating ?? null;
        break;
      case 'clean-games':
        metrics.cleanGames = await repo.cleanGames(playerId, goal.createdAt);
        break;
      case 'puzzles-week':
        metrics.puzzlesThisWeek = await repo.puzzlesSolved(
          playerId,
          (await weekStarts(playerId, at)).thisWeek,
        );
        break;
      case 'accuracy':
        metrics.accuracies = await repo.accuracies(playerId, goal.createdAt, ACCURACY_GAMES);
        break;
      case 'fix-mistakes':
        metrics.fixed = (await repo.families(playerId)).fixed;
        break;
      case 'games-played':
        metrics.gamesPlayed = await repo.gamesPlayed(playerId, goal.createdAt);
        break;
      case 'theme-puzzles':
        metrics.themePuzzles = params.theme
          ? await repo.themePuzzles(playerId, params.theme, goal.createdAt)
          : 0;
        break;
      case 'lessons-passed':
        metrics.lessonsPassed = await repo.lessonsPassed(playerId, goal.createdAt);
        break;
      case 'adaptive-level':
        metrics.adaptiveRating = await repo.adaptiveRating(playerId);
        break;
    }
    return metrics;
  }

  async function viewOf(playerId: string, goal: GoalRow, at: Date): Promise<GoalView> {
    const params = goal.params as GoalParams;
    const progress = goalProgress({ ...goal, params }, await metricsOf(playerId, goal, at));
    let achievedAt = goal.achievedAt;
    if (!achievedAt && progress.done) {
      achievedAt = at;
      await repo.achieve(goal.id, at);
    }
    return {
      id: goal.id,
      kind: goal.kind,
      target: goal.target,
      timeClass: params.timeClass ?? null,
      theme: params.theme ?? null,
      start: params.start ?? null,
      current: progress.current,
      createdAt: goal.createdAt.toISOString(),
      achievedAt: achievedAt?.toISOString() ?? null,
    };
  }

  app.get('/goals', async (request, reply) => {
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const at = now();
    const rows = await repo.list(playerId, new Date(at.getTime() - ACHIEVED_SHOWN_DAYS * DAY_MS));
    const views: GoalView[] = [];
    for (const row of rows) views.push(await viewOf(playerId, row, at));
    const active = views.filter((g) => !g.achievedAt).map((g) => g.kind);
    let suggestions: GoalsResponse['suggestions'] = [];
    if (active.length < MAX_ACTIVE_GOALS) {
      const [profile, ratings, families, weeks, player, accuracies] = await Promise.all([
        games.profile(playerId) as Promise<PlayerProfile | null>,
        repo.ratings(playerId),
        repo.families(playerId),
        weekStarts(playerId, at),
        players.findById(playerId),
        repo.accuracies(playerId, new Date(0), ACCURACY_GAMES),
      ]);
      const [sinceLastWeek, thisWeek] = await Promise.all([
        repo.puzzlesSolved(playerId, weeks.lastWeek),
        repo.puzzlesSolved(playerId, weeks.thisWeek),
      ]);
      const latest: Record<string, number> = {};
      for (const r of ratings) latest[r.timeClass] ??= r.rating;
      suggestions = suggestGoals(profile, {
        ratings: latest,
        puzzlesLastWeek: sinceLastWeek - thisWeek,
        openFamilies: families.open,
        recentAccuracy: recentAccuracy(accuracies),
        active,
        newPlayer:
          player?.level === 'new'
            ? {
                adaptiveRating: await repo.adaptiveRating(playerId),
                theme: weakestTheme(profile) ?? FIRST_THEME,
              }
            : undefined,
      });
    }
    const response: GoalsResponse = { goals: views, suggestions };
    return response;
  });

  app.post('/goals', async (request, reply) => {
    const body = goalInputSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid goal' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const at = now();
    const active = (await repo.list(playerId, at)).filter((g) => !g.achievedAt);
    if (active.length >= MAX_ACTIVE_GOALS) {
      return reply.code(409).send({ error: 'too many goals' });
    }
    const sameKind = () => reply.code(409).send({ error: 'a goal of this kind is already set' });
    if (active.some((g) => g.kind === body.data.kind)) return sameKind();
    const goal = body.data;
    let params: GoalParams = {};
    if (goal.kind === 'rating') {
      const rating = (await repo.ratings(playerId)).find((r) => r.timeClass === goal.timeClass);
      params = { timeClass: goal.timeClass, source: rating?.source, start: rating?.rating ?? null };
    } else if (goal.kind === 'fix-mistakes') {
      params = { start: (await repo.families(playerId)).fixed };
    } else if (goal.kind === 'theme-puzzles') {
      params = { theme: goal.theme };
    } else if (goal.kind === 'adaptive-level') {
      params = { start: await repo.adaptiveRating(playerId) };
    }
    // A request racing this one may have set the same kind since the check above.
    const row = await repo.create(playerId, { kind: goal.kind, target: goal.target, params });
    if (!row) return sameKind();
    return reply.code(201).send(await viewOf(playerId, row, at));
  });

  app.delete('/goals/:id', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: 'invalid goal' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    if (!(await repo.remove(playerId, params.data.id))) {
      return reply.code(404).send({ error: 'unknown goal' });
    }
    return reply.code(204).send();
  });
};
