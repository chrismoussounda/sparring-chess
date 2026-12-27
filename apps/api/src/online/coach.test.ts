import { Coach, type CoachReply } from '@sparring/coach';
import { expect, it, vi } from 'vitest';
import { onlineCoach } from './coach.js';

const MODELS = { fast: 'fast', deep: 'deep' };
const REPLY: CoachReply = { text: 'Nf3 holds.', inputTokens: 1, outputTokens: 1, refused: false };
const CALL = { model: 'fast', system: 's', prompt: 'p', effort: 'low' as const };

it('asks the website while an account is connected, and pauses at its limit', async () => {
  let token: string | null = null;
  let clock = 0;
  const fetch = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(`${JSON.stringify({ reply: REPLY })}\n`),
  );
  const online = onlineCoach({
    token: () => token,
    siteUrl: 'https://site.test',
    models: MODELS,
    fetch,
    now: () => clock,
  });
  const coach = new Coach({
    get model() {
      return online.model;
    },
    budget: online.budget,
    cache: { get: async () => null } as never,
    models: MODELS,
  });
  expect(await coach.canAsk('ann')).toBe(false);

  token = 'abc';
  expect(await coach.canAsk('ann')).toBe(true);
  expect(await online.model!.complete(CALL)).toEqual(REPLY);
  expect(fetch.mock.lastCall![0]).toBe('https://site.test/api/coach/proxy');
  expect(fetch.mock.lastCall![1]!.headers).toMatchObject({ authorization: 'Bearer abc' });

  fetch.mockResolvedValueOnce(new Response('{"error":"player-limit"}', { status: 429 }));
  await expect(online.model!.complete(CALL)).rejects.toMatchObject({ status: 429 });
  expect(await coach.canAsk('ann')).toBe(false);
  clock += 10 * 60_000;
  expect(await coach.canAsk('ann')).toBe(true);

  const burst = { status: 429, headers: { 'retry-after': '20' } };
  fetch.mockResolvedValueOnce(new Response('{"error":"too many requests"}', burst));
  await expect(online.model!.complete(CALL)).rejects.toMatchObject({ status: 429 });
  expect(await coach.canAsk('ann')).toBe(false);
  token = 'another account';
  expect(await coach.canAsk('ann')).toBe(true);
  token = 'abc';
  clock += 20_000;
  expect(await coach.canAsk('ann')).toBe(true);
});
