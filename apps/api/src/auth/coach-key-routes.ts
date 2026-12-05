import type { KeyCheck } from '@sparring/coach';
import type { AccountRepo } from '@sparring/db';
import { coachKeySchema, type CoachKeyView } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { coachKeyHint, sealCoachKey } from './coachKey.js';

export interface CoachKeyDeps {
  accounts: Pick<AccountRepo, 'setCoachKey'>;
  /** Null when BYOK_ENCRYPTION_KEY is unset: keys cannot be stored. */
  secret: Buffer | null;
  check: (key: string) => Promise<KeyCheck>;
}

export const coachKeyRoutes: FastifyPluginAsync<CoachKeyDeps> = async (
  app,
  { accounts, secret, check },
) => {
  app.put('/account/coach-key', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    if (!secret) return reply.code(503).send({ error: 'own keys are off on this server' });
    const body = coachKeySchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'not an Anthropic API key' });
    const { key } = body.data;
    const result = await check(key);
    if (result === 'refused') return reply.code(422).send({ error: 'Anthropic refused the key' });
    if (result === 'unreachable') {
      return reply.code(502).send({ error: 'could not reach Anthropic to check the key' });
    }
    const hint = coachKeyHint(key);
    await accounts.setCoachKey(accountId, sealCoachKey(key, secret, accountId), hint);
    const view: CoachKeyView = { available: true, hint };
    return view;
  });

  app.delete('/account/coach-key', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    await accounts.setCoachKey(accountId, null, null);
    return reply.code(204).send();
  });
};
