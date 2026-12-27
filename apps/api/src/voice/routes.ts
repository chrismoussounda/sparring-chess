import { speechRequestSchema } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { VoiceBudget } from './budget.js';
import { SpeechRefused, type Synthesize } from './google.js';

export interface VoiceDeps {
  synthesize: Synthesize;
  budget: Pick<VoiceBudget, 'claim'>;
}

/** The coach repeats its fixed sentences: kept, they cost no characters. */
const KEPT_SENTENCES = 200;

export const voiceRoutes: FastifyPluginAsync<VoiceDeps> = async (app, { synthesize, budget }) => {
  const kept = new Map<string, Buffer>();

  app.post('/voice/speech', async (request, reply) => {
    const accountId = request.account?.id;
    if (!accountId) return reply.code(401).send({ error: 'not signed in' });
    const body = speechRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'bad-request' });
    const { text, lang, voice } = body.data;

    const key = `${voice}:${lang}:${text}`;
    let audio = kept.get(key);
    if (!audio) {
      const claim = await budget.claim(accountId, text.length);
      if (!claim.ok) return reply.code(429).send({ error: claim.error });
      try {
        audio = await synthesize(body.data);
      } catch (err) {
        request.log.warn({ err }, 'speech failed');
        if (err instanceof SpeechRefused) await claim.refund();
        return reply.code(502).send({ error: 'speech-failed' });
      }
    }
    // Set again on a hit, so the sentence said longest ago is the one dropped.
    kept.delete(key);
    kept.set(key, audio);
    if (kept.size > KEPT_SENTENCES) kept.delete(kept.keys().next().value!);
    return reply.type('audio/mpeg').header('cache-control', 'no-store').send(audio);
  });
};
