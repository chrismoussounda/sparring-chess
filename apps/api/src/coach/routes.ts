import { PassThrough } from 'node:stream';
import { coachToneSchema, isValidFen, SUPPORTED_LANGUAGES } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { askCoach, studyContext } from './ask.js';
import type { SessionCoachDeps } from '../play/session.js';

const askBodySchema = z.object({
  fen: z.string().max(100),
  question: z.string().trim().min(1).max(500),
  history: z.array(z.string().max(10)).max(600).default([]),
  lang: z.enum(SUPPORTED_LANGUAGES),
  about: z
    .object({
      kind: z.enum(['trap', 'idea']),
      id: z.string().max(40),
      color: z.enum(['white', 'black']).optional(),
    })
    .optional(),
  tone: coachToneSchema.default('encouraging'),
});

export interface CoachRoutesOptions {
  coach: Omit<SessionCoachDeps, 'subject'> | null;
}

/** "Ask the coach" outside a game; the answer streams as one JSON object per line. */
export const coachRoutes: FastifyPluginAsync<CoachRoutesOptions> = async (app, { coach }) => {
  app.post('/coach/ask', async (request, reply) => {
    const body = askBodySchema.safeParse(request.body);
    if (
      !body.success ||
      !isValidFen(body.data.fen) ||
      (body.data.about && !studyContext(body.data.about, body.data.lang))
    ) {
      return reply.code(400).send({ error: 'bad-request' });
    }
    if (!coach) return reply.code(503).send({ error: 'engine-unavailable' });

    const stream = new PassThrough();
    const write = (event: object) => stream.write(`${JSON.stringify(event)}\n`);
    void askCoach(coach.engine, coach.service, { ...body.data, subject: request.ip }, (text) =>
      write({ type: 'delta', text }),
    )
      .then((result) => write({ type: 'done', ...result }))
      .catch(() => write({ type: 'error' }))
      .finally(() => stream.end());
    return reply.type('application/x-ndjson').send(stream);
  });
};
