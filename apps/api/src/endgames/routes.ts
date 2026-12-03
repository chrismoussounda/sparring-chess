import type { EndgameReviewState, EndgameRepo, PlayerRepo } from '@sparring/db';
import {
  ENDGAME_LESSONS,
  endgameLesson,
  puzzleAttemptSchema,
  schedulePuzzle,
  type EndgameAttemptResult,
  type EndgameReviewView,
  type EndgamesView,
  type SrsCard,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { tokenPlayer } from '../players/routes.js';

export interface EndgamesDeps {
  repo: EndgameRepo;
  players: PlayerRepo;
  now?: () => Date;
}

const UNSEEN: EndgameReviewState = {
  status: 'new',
  timesSeen: 0,
  timesFixed: 0,
  card: null,
  nextDueAt: null,
};

const lessonParams = z.object({ id: z.string().max(64) });
const mistakeParams = z.object({ id: z.uuid() });

export const endgamesRoutes: FastifyPluginAsync<EndgamesDeps> = async (
  app,
  { repo, players, now = () => new Date() },
) => {
  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const playerId = await tokenPlayer(players, request);
    if (!playerId) await reply.code(401).send({ error: 'this device has no player' });
    return playerId;
  }

  const review = (state: EndgameReviewState, at: Date): EndgameReviewView => ({
    status: state.status,
    timesSeen: state.timesSeen,
    timesFixed: state.timesFixed,
    nextDueAt: state.nextDueAt?.toISOString() ?? null,
    due: !!state.nextDueAt && state.nextDueAt <= at,
  });

  function grade(state: EndgameReviewState, attempt: z.output<typeof puzzleAttemptSchema>) {
    const next = schedulePuzzle(
      { ...state, card: state.card as SrsCard | null },
      attempt.success,
      now(),
      attempt.hints,
    );
    const result: EndgameAttemptResult = {
      status: next.status,
      timesFixed: next.timesFixed,
      nextDueAt: next.nextDueAt.toISOString(),
    };
    return { record: { ...attempt, ...next }, result };
  }

  app.get('/endgames', async (request, reply) => {
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const at = now();
    const [lessons, mistakes, waiting] = await Promise.all([
      repo.lessons(playerId),
      repo.mistakes(playerId),
      repo.waiting(playerId, at),
    ]);
    const byId = new Map(lessons.map((row) => [row.lessonId, row]));
    const view: EndgamesView = {
      lessons: ENDGAME_LESSONS.map((lesson) => {
        const row = byId.get(lesson.id);
        return { id: lesson.id, completed: !!row?.completedAt, ...review(row ?? UNSEEN, at) };
      }),
      own: mistakes.map((m) => ({
        id: m.id,
        gameId: m.gameId,
        ply: m.ply,
        fen: m.fen,
        played: m.played,
        best: m.best,
        before: m.before,
        after: m.after,
        pieces: m.pieces,
        opponent: m.myColor === 'white' ? m.black : m.white,
        playedAt: m.playedAt.toISOString(),
        ...review(m, at),
      })),
      waiting,
    };
    return view;
  });

  app.post('/endgames/lessons/:id/attempt', async (request, reply) => {
    const params = lessonParams.safeParse(request.params);
    const body = puzzleAttemptSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid attempt' });
    if (!params.success || !endgameLesson(params.data.id)) {
      return reply.code(404).send({ error: 'unknown lesson' });
    }
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const state = (await repo.lesson(playerId, params.data.id)) ?? UNSEEN;
    const { record, result } = grade(state, body.data);
    await repo.recordLesson(playerId, params.data.id, record);
    return result;
  });

  app.post('/endgames/mistakes/:id/attempt', async (request, reply) => {
    const params = mistakeParams.safeParse(request.params);
    const body = puzzleAttemptSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid attempt' });
    if (!params.success) return reply.code(404).send({ error: 'unknown endgame' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    const mistake = await repo.mistake(playerId, params.data.id);
    if (!mistake) return reply.code(404).send({ error: 'unknown endgame' });
    const { record, result } = grade(mistake, body.data);
    await repo.recordMistake(playerId, mistake.id, record);
    return result;
  });
};
