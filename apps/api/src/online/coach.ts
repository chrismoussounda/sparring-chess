import {
  CoachProxyError,
  proxyModel,
  UNLIMITED_QUOTA,
  type CoachModel,
  type CoachQuota,
} from '@sparring/coach';
import type { Fetch } from '@sparring/import';

export interface OnlineCoachDeps {
  token: () => string | null;
  siteUrl: string;
  models: { fast: string; deep: string };
  fetch: Fetch;
  now?: () => number;
}

/** Once the day's messages are spent. */
const PAUSE_MS = 10 * 60_000;
/** After too many calls in a minute, when the website does not say how long to wait. */
const BURST_MS = 60_000;

/** The website's coach, on the connected account's own quota: the website counts, not the app. */
export function onlineCoach({ token, siteUrl, models, fetch, now = Date.now }: OnlineCoachDeps) {
  let pause = { token: null as string | null, until: 0 };
  const site = proxyModel({
    url: `${siteUrl}/api/coach/proxy`,
    models,
    headers: () => ({ authorization: `Bearer ${token() ?? ''}` }),
    fetch,
  });
  const model: CoachModel = {
    async complete(request, onText) {
      try {
        return await site.complete(request, onText);
      } catch (err) {
        if (err instanceof CoachProxyError && err.status === 429) {
          const spent = err.reason === 'player-limit' || err.reason === 'global-limit';
          const wait = spent ? PAUSE_MS : (err.retryAfterMs ?? BURST_MS);
          pause = { token: token(), until: now() + wait };
        }
        throw err;
      }
    },
  };
  const limit = async () =>
    pause.token === token() && now() < pause.until ? 'player-limit' : 'ok';
  const budget: CoachQuota = { ...UNLIMITED_QUOTA, check: limit, claim: limit };
  return {
    /** Null while no account is connected: the coach then uses its templates. */
    get model() {
      return token() ? model : null;
    },
    budget,
  };
}
