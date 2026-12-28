import type { ChangesRepo, SyncPlayer } from '@sparring/db';
import {
  SYNC_SCHEMA_HEADER,
  syncPullQuerySchema,
  syncPushSchema,
  type SyncPlayerView,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';

export interface SyncDeps {
  changes: Pick<ChangesRepo, 'pull' | 'push'>;
  players(accountId: string): Promise<SyncPlayer[]>;
  schema: string;
}

// A page of analysed games, with their engine lines, is far above Fastify's 1 MiB default.
const PUSH_BODY_LIMIT = 32 * 1024 * 1024;

export const syncRoutes: FastifyPluginAsync<SyncDeps> = async (
  app,
  { changes, players, schema },
) => {
  // Rows from another version would lose the columns this one does not know, without a word.
  app.addHook('preHandler', async (request, reply) => {
    const theirs = request.headers[SYNC_SCHEMA_HEADER];
    if (theirs !== undefined && theirs !== schema) {
      return reply.code(409).send({ error: 'another version' });
    }
  });

  app.get('/sync/players', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const views: SyncPlayerView[] = await players(accountId);
    return views;
  });

  app.get('/sync/pull', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const query = syncPullQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid sync query' });
    const page: SyncPullResponse = await changes.pull(
      accountId,
      query.data.since ?? null,
      query.data.limit,
      query.data.device,
    );
    return page;
  });

  app.post('/sync/push', { bodyLimit: PUSH_BODY_LIMIT }, async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const body = syncPushSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid sync push' });
    const result: SyncPushResponse = await changes.push(
      accountId,
      body.data.device,
      body.data.changes,
    );
    return result;
  });
};
