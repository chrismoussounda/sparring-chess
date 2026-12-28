import { createHash } from 'node:crypto';
import type { AccountRepo, AppConnectionRepo } from '@sparring/db';
import {
  appConnectSchema,
  appTokenSchema,
  type AppConnectionView,
  type AppTokenView,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { hashToken, newToken } from '../players/repo.js';
import { accountOf } from './sessions.js';

export interface AppConnectionDeps {
  apps: AppConnectionRepo;
  accounts: Pick<AccountRepo, 'byId' | 'owns' | 'players'>;
  now?: () => Date;
}

const CODE_TTL_MS = 5 * 60_000;

const bearer = (request: FastifyRequest) =>
  /^Bearer ([\w-]{43})$/.exec(request.headers.authorization ?? '')?.[1];

/** Connects a desktop app to the signed-in account: RFC 8252, with a loopback redirect and PKCE. */
export const appConnectionRoutes: FastifyPluginAsync<AppConnectionDeps> = async (app, deps) => {
  const { apps, accounts } = deps;
  const now = deps.now ?? (() => new Date());

  app.post('/account/apps/authorize', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const body = appConnectSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid link' });
    const { challenge, state, port, name } = body.data;
    const code = newToken();
    await apps.addCode(
      hashToken(code),
      { accountId, challenge, name },
      new Date(now().getTime() + CODE_TTL_MS),
    );
    const query = new URLSearchParams({ code, state });
    return { redirect: `http://127.0.0.1:${port}/api/online/callback?${query}` };
  });

  app.post('/account/apps/token', async (request, reply) => {
    const body = appTokenSchema.safeParse(request.body);
    const code = body.success ? await apps.takeCode(hashToken(body.data.code)) : null;
    const challenge =
      body.success && createHash('sha256').update(body.data.verifier).digest('base64url');
    const account = code && code.challenge === challenge && (await accounts.byId(code.accountId));
    if (!account) return reply.code(400).send({ error: 'invalid or expired code' });
    const token = newToken();
    await apps.add(account.id, hashToken(token), code.name);
    const view: AppTokenView = {
      token,
      accountId: account.id,
      name: account.email ?? account.lichessId,
    };
    return reply.code(201).send(view);
  });

  app.get('/account/apps', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const views: AppConnectionView[] = (await apps.list(accountId)).map((connection) => ({
      ...connection,
      createdAt: connection.createdAt.toISOString(),
      lastUsedAt: connection.lastUsedAt.toISOString(),
    }));
    return views;
  });

  app.delete<{ Params: { id: string } }>('/account/apps/:id', async (request, reply) => {
    const { id } = request.params;
    const token = bearer(request);
    if (id === 'current' && token) {
      const connection = await apps.use(hashToken(token));
      if (connection) await apps.remove(connection.accountId, connection.id);
      return reply.code(204).send();
    }
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const known = /^[0-9a-f-]{36}$/.test(id) && (await apps.remove(accountId, id));
    return known ? reply.code(204).send() : reply.code(404).send({ error: 'unknown app' });
  });
};

/**
 * Lets a connected app act for its account on the routes registered in the same scope only: its
 * token opens the sync and the coach, never the account's settings.
 */
export const appTokenHook =
  ({ apps, accounts }: AppConnectionDeps) =>
  async (request: FastifyRequest) => {
    const token = bearer(request);
    if (request.account || !token) return;
    const connection = await apps.use(hashToken(token));
    if (connection) request.account = accountOf(accounts, connection.accountId);
  };
