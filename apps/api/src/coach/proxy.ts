import { PassThrough } from 'node:stream';
import type { CoachBudget, CoachModel } from '@sparring/coach';
import { coachProxyRequestSchema, type CoachProxyLine } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { OwnCoachModel } from '../auth/coachKey.js';

export interface CoachProxyDeps {
  model: CoachModel | null;
  budget: CoachBudget;
  models: { fast: string; deep: string };
  own?: OwnCoachModel | null;
}

/** Coach calls from apps that hold no model key: on the account's saved key, else on its daily quota. */
export const coachProxyRoutes: FastifyPluginAsync<CoachProxyDeps> = async (
  app,
  { model, budget, models, own },
) => {
  app.post('/coach/proxy', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const body = coachProxyRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'bad-request' });
    const mine = own ? await own(accountId) : null;
    if (!mine && !model) return reply.code(503).send({ error: 'coach-unavailable' });
    const subject = `proxy:${accountId}`;
    // An account's own key is billed to it: no quota, no server tokens.
    if (!mine) {
      const claimed = await budget.claim(subject);
      if (claimed !== 'ok') return reply.code(429).send({ error: claimed });
    }
    const use = mine ?? { model: model!, models };

    const { tier, ...call } = body.data;
    const stream = new PassThrough();
    const write = (line: CoachProxyLine) => stream.write(`${JSON.stringify(line)}\n`);
    void use.model
      .complete({ model: use.models[tier], ...call }, (delta) => write({ delta }))
      .then(
        async (answer) => {
          write({ reply: answer });
          if (mine) return;
          await budget.spend(answer.inputTokens + answer.outputTokens);
          if (answer.refused) await budget.refund(subject);
        },
        async (err: unknown) => {
          request.log.warn({ err }, 'coach proxy call failed');
          write({ error: 'model-failed' });
          if (!mine) await budget.refund(subject);
        },
      )
      .catch((err: unknown) => request.log.error({ err }, 'could not count a coach proxy call'))
      .finally(() => stream.end());
    return reply.type('application/x-ndjson').send(stream);
  });
};
