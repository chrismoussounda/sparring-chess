import type { KeyCheck } from '@sparring/coach';
import type { AccountRepo } from '@sparring/db';
import { coachKeySchema, type CoachKeyView, type SavedCoachKey } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { seal } from '../sealed.js';
import { coachKeyHint } from './coachKey.js';

export interface KeyToCheck {
  baseUrl: string;
  key: string;
  model: string;
}

export interface CoachKeyDeps {
  accounts: Pick<AccountRepo, 'setCoachKey'>;
  /** Null when BYOK_ENCRYPTION_KEY is unset: keys cannot be stored. */
  secret: Buffer | null;
  check: (key: KeyToCheck) => Promise<KeyCheck>;
}

const refusals: Record<Exclude<KeyCheck, 'ok'>, [number, string]> = {
  refused: [422, 'the server refused the key'],
  'no-credit': [422, 'the account behind the key has no credit or plan'],
  'unknown-model': [422, 'the server does not know this model'],
  'private-address': [422, 'not a public https address'],
  unreachable: [502, 'could not reach the server to check the key'],
};

export const coachKeyRoutes: FastifyPluginAsync<CoachKeyDeps> = async (
  app,
  { accounts, secret, check },
) => {
  app.put('/account/coach-key', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    if (!secret) return reply.code(503).send({ error: 'own keys are off on this server' });
    const body = coachKeySchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid coach key' });
    const { baseUrl, key, modelFast, modelDeep = null } = body.data;
    const models = modelDeep && modelDeep !== modelFast ? [modelFast, modelDeep] : [modelFast];
    const results = await Promise.all(models.map((model) => check({ baseUrl, key, model })));
    const failed = results.find((result) => result !== 'ok');
    if (failed) {
      const [status, error] = refusals[failed];
      return reply.code(status).send({ error, reason: failed });
    }
    const saved: SavedCoachKey = { hint: coachKeyHint(key), baseUrl, modelFast, modelDeep };
    await accounts.setCoachKey(accountId, {
      ...saved,
      sealed: seal(key, secret, accountId),
    });
    const view: CoachKeyView = { available: true, saved };
    return view;
  });

  app.delete('/account/coach-key', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    await accounts.setCoachKey(accountId, null);
    return reply.code(204).send();
  });
};
