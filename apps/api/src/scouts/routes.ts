import type { PlayerRepo, ScoutRow, ScoutStore } from '@sparring/db';
import {
  recordItem,
  scoutAction,
  scoutRequestSchema,
  type ScoutReport,
  type ScoutView,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { tokenPlayer } from '../players/routes.js';

export interface ScoutsDeps {
  store: Pick<ScoutStore, 'request' | 'scout' | 'record'>;
  players: Pick<PlayerRepo, 'tokenOwner'>;
  jobs: { scout(scoutId: string, action: 'fetch' | 'analyse'): Promise<void> };
}

export function scoutView(row: ScoutRow, report: ScoutReport | null): ScoutView {
  return {
    id: row.id,
    source: row.source,
    username: row.username,
    displayName: row.displayName,
    depth: row.depth,
    status: row.status,
    error: row.error,
    ratings: row.ratings,
    games: row.games,
    builtAt: row.builtAt?.toISOString() ?? null,
    report,
  };
}

export const scoutsRoutes: FastifyPluginAsync<ScoutsDeps> = async (
  app,
  { store, players, jobs },
) => {
  const viewOf = async (row: ScoutRow, playerId: string | null) => {
    const report = row.report as ScoutReport | null;
    if (!report || !playerId) return scoutView(row, report);
    const record = recordItem(await store.record(playerId, row.source, row.username));
    return scoutView(row, record ? { ...report, items: [record, ...report.items] } : report);
  };

  // A scout fetches a year of games and can run the engine for an hour: only known players start one.
  app.post('/scouts', async (request, reply) => {
    const playerId = await tokenPlayer(players, request);
    if (!playerId) return reply.code(401).send({ error: 'device token required' });
    const body = scoutRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid scout request' });
    const { source, username, depth } = body.data;
    const { scout, action } = await store.request(source, username, depth, (current) =>
      scoutAction(current, depth, new Date()),
    );
    if (action) await jobs.scout(scout.id, action);
    return reply.code(action ? 202 : 200).send(await viewOf(scout, playerId));
  });

  app.get('/scouts/:id', async (request, reply) => {
    const id = z.uuid().safeParse((request.params as { id: string }).id);
    const row = id.success ? await store.scout(id.data) : null;
    if (!row) return reply.code(404).send({ error: 'unknown scout' });
    return viewOf(row, await tokenPlayer(players, request));
  });
};
