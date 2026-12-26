import type { CampRepo, PlayerRepo, SavedCampRepo } from '@sparring/db';
import {
  CAMP_GRADES,
  campCardRequestSchema,
  campPlan,
  campGradeSchema,
  campTurnRequestSchema,
  positionKey,
  replay,
  reviewCard,
  savedCampSchema,
  type CampCardView,
  type CampGradeView,
  type SavedCampView,
  type SrsCard,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { Chess } from 'chess.js';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';
import { campTurn, IllegalCampMoves, type CampDeps } from './turn.js';

export interface CampRoutesDeps extends CampDeps {
  players: PlayerRepo;
  cards?: CampRepo | null;
  saved?: SavedCampRepo | null;
  now?: () => Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const START = new Chess().fen();

export const campRoutes: FastifyPluginAsync<CampRoutesDeps> = async (app, deps) => {
  const now = deps.now ?? (() => new Date());

  // Each turn runs the engine twice: only known players start one.
  app.post('/camp/turn', { bodyLimit: 8192 }, async (request, reply) => {
    const body = campTurnRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid camp turn' });
    if (!(await editorOf(deps.players, request))) {
      return reply.code(401).send({ error: 'this device has no player' });
    }
    try {
      return await campTurn(deps, body.data);
    } catch (error) {
      if (error instanceof IllegalCampMoves) return reply.code(400).send({ error: 'illegal move' });
      throw error;
    }
  });

  const { saved } = deps;
  if (saved) {
    app.get('/camp/saved', async (request, reply) => {
      const playerId = await editorOf(deps.players, request);
      if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
      const camps = await saved.list(playerId);
      return camps.map(
        ({ plan: _plan, updatedAt, ...camp }) =>
          ({
            ...camp,
            over: replay(START, camp.moves).chess.isGameOver(),
            updatedAt: updatedAt.toISOString(),
          }) as SavedCampView,
      );
    });

    app.put('/camp/saved', { bodyLimit: 16384 }, async (request, reply) => {
      const body = savedCampSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid camp' });
      const playerId = await editorOf(deps.players, request);
      if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
      let chess;
      try {
        chess = replay(START, body.data.moves).chess;
      } catch {
        return reply.code(400).send({ error: 'illegal move' });
      }
      if ((chess.turn() === 'w') !== (body.data.color === 'white') && !chess.isGameOver()) {
        return reply.code(400).send({ error: 'not the player to move' });
      }
      const id = await saved.save(playerId, { ...body.data, plan: campPlan(body.data) }, now());
      return { id };
    });

    app.delete('/camp/saved/:id', async (request, reply) => {
      const id = z.uuid().safeParse((request.params as { id: string }).id);
      const playerId = await editorOf(deps.players, request);
      if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
      if (!id.success || !(await saved.remove(playerId, id.data))) {
        return reply.code(404).send({ error: 'unknown camp' });
      }
      return reply.code(204).send();
    });
  }

  const { cards } = deps;
  if (!cards) return;

  app.post('/camp/cards', { bodyLimit: 8192 }, async (request, reply) => {
    const body = campCardRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid camp card' });
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    let chess;
    try {
      chess = replay(START, body.data.moves).chess;
    } catch {
      return reply.code(400).send({ error: 'illegal move' });
    }
    // The card asks the player for a move, so the position must be theirs to play.
    if ((chess.turn() === 'w') !== (body.data.color === 'white') || chess.isGameOver()) {
      return reply.code(400).send({ error: 'not the player to move' });
    }
    const { missed = false, ...card } = body.data;
    const id = await cards.save(
      playerId,
      // Without its move counters, so another move order to the position finds the same card.
      { ...card, fen: `${positionKey(chess.fen())} 0 1` },
      new Date(now().getTime() + DAY_MS),
      missed,
    );
    return reply.code(201).send({ id });
  });

  app.get('/camp/cards/:id', async (request, reply) => {
    const id = z.uuid().safeParse((request.params as { id: string }).id);
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const card = id.success ? await cards.get(playerId, id.data) : null;
    if (!card) return reply.code(404).send({ error: 'unknown card' });
    const view: CampCardView = {
      id: card.id,
      color: card.color,
      moves: card.moves,
      opening: card.opening,
      elo: card.elo,
    };
    return view;
  });

  app.post('/camp/cards/:id/grade', async (request, reply) => {
    const id = z.uuid().safeParse((request.params as { id: string }).id);
    const body = campGradeSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid grade' });
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const card = id.success ? await cards.get(playerId, id.data) : null;
    if (!card) return reply.code(404).send({ error: 'unknown card' });
    // One grade per due date: a reload or a second answer must not push the card further out.
    if (card.nextDueAt && card.nextDueAt > now()) {
      const view: CampGradeView = { dueAt: card.nextDueAt.toISOString() };
      return view;
    }
    const { verdict } = body.data;
    const at = now();
    const next = reviewCard(card.card as SrsCard | null, CAMP_GRADES[verdict], at);
    if (
      !(await cards.graded(playerId, card.id, next, new Date(next.due), verdict === 'logical', at))
    ) {
      // Another request graded it in between.
      const latest = await cards.get(playerId, card.id);
      const view: CampGradeView = {
        dueAt: (latest?.nextDueAt ?? new Date(next.due)).toISOString(),
      };
      return view;
    }
    const view: CampGradeView = { dueAt: next.due };
    return view;
  });
};
