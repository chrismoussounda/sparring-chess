import type { PlayerRepo, ReviewContent, ReviewDueRow, ReviewRepo } from '@sparring/db';
import {
  ENDGAME_LESSONS,
  LESSONS,
  lessonById,
  reviewDueQuerySchema,
  tryIndexes,
  type ReviewCountView,
  type ReviewDueView,
  type ReviewItem,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { editorOf } from '../auth/editor.js';
import { drillMoves, firstDue, type DrillMovesRepo } from '../repertoire/drillMoves.js';

export interface ReviewDeps {
  repo: ReviewRepo;
  players: PlayerRepo;
  repertoire: DrillMovesRepo;
  now?: () => Date;
}

export const REVIEW_CONTENT: Omit<ReviewContent, 'openings'> = {
  lessonPositions: LESSONS.flatMap((l) => tryIndexes(l).map((idx) => `${l.id}:${idx}`)),
  endgameLessons: ENDGAME_LESSONS.map((l) => l.id),
};

async function reviewContent(
  repertoire: DrillMovesRepo,
  playerId: string,
  now: Date,
): Promise<ReviewContent> {
  const openings: ReviewContent['openings'][number][] = [];
  for (const color of ['white', 'black'] as const) {
    const due = firstDue(await drillMoves(repertoire, playerId, color), now);
    if (due) openings.push({ color, ...due });
  }
  return { ...REVIEW_CONTENT, openings };
}

/** Null when the card points at content that no longer exists. */
export function reviewItem(row: ReviewDueRow): ReviewItem | null {
  const base = { source: row.source, id: row.id, dueAt: row.dueAt.toISOString() };
  if (row.source === 'lesson') {
    const [lessonId = '', idx] = row.id.split(':');
    const step = lessonById(lessonId)?.steps[Number(idx)];
    return step?.kind === 'try' ? { ...base, fen: step.fen, lessonId } : null;
  }
  if (row.source === 'endgame' && row.id.startsWith('lesson:')) {
    const lesson = ENDGAME_LESSONS.find((l) => `lesson:${l.id}` === row.id);
    return lesson ? { ...base, fen: lesson.fen, lessonId: lesson.id } : null;
  }
  if (row.source === 'opening') {
    const color = row.id.startsWith('black:') ? 'black' : 'white';
    // Repertoire positions are stored without move counters.
    return row.fen ? { ...base, fen: `${row.fen} 0 1`, color } : null;
  }
  return row.fen ? { ...base, fen: row.fen } : null;
}

export const reviewRoutes: FastifyPluginAsync<ReviewDeps> = async (
  app,
  { repo, players, repertoire, now = () => new Date() },
) => {
  app.get('/review/due', async (request, reply) => {
    const query = reviewDueQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const at = now();
    const content = await reviewContent(repertoire, playerId, at);
    const rows = await repo.due(playerId, at, query.data.limit, content);
    const view: ReviewDueView = {
      items: rows.map(reviewItem).filter((item) => item !== null),
    };
    return view;
  });

  app.get('/review/count', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const at = now();
    const content = await reviewContent(repertoire, playerId, at);
    const view: ReviewCountView = { count: await repo.count(playerId, at, content) };
    return view;
  });
};
