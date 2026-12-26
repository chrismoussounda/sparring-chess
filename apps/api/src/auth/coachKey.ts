import {
  openaiCompatibleModel,
  publicFetch,
  type Coach,
  type CoachModel,
  type OpenAICompatibleOptions,
} from '@sparring/coach';
import type { Account, AccountRepo } from '@sparring/db';
import type { SavedCoachKey } from '@sparring/shared';
import type { FastifyBaseLogger } from 'fastify';
import { unseal } from '../sealed.js';
import type { SessionAccount } from './sessions.js';

export const coachKeyHint = (key: string) => key.slice(-4);

export const savedCoachKey = (account: Account): SavedCoachKey | null =>
  account.coachKey && account.coachKeyHint && account.coachBaseUrl && account.coachModelFast
    ? {
        hint: account.coachKeyHint,
        baseUrl: account.coachBaseUrl,
        modelFast: account.coachModelFast,
        modelDeep: account.coachModelDeep,
      }
    : null;

const ownModel = (options: OpenAICompatibleOptions) =>
  openaiCompatibleModel({ ...options, fetch: publicFetch });

export type OwnCoach = (accountId: string) => Promise<Coach | null>;
export type OwnCoachModel = (
  accountId: string,
) => Promise<{ model: CoachModel; models: { fast: string; deep: string } } | null>;

export interface OwnCoachDeps {
  accounts: Pick<AccountRepo, 'byId'>;
  secret: Buffer;
  coach: Coach;
  model?: (options: OpenAICompatibleOptions) => CoachModel;
  log: FastifyBaseLogger;
}

export function ownCoachModel(deps: Omit<OwnCoachDeps, 'coach'>): OwnCoachModel {
  const { accounts, secret, model = ownModel } = deps;
  // deps.log is read when needed: the server passes a getter for a logger made later.
  return async (accountId) => {
    const account = await accounts.byId(accountId).then(
      (row) => row,
      (err: unknown) => void deps.log.warn({ err }, 'could not read the coach key'),
    );
    const saved = account && savedCoachKey(account);
    if (!account?.coachKey || !saved) return null;
    const key = unseal(account.coachKey, secret, accountId);
    if (!key) {
      deps.log.warn(
        { accountId },
        'could not open the coach key: was BYOK_ENCRYPTION_KEY changed?',
      );
      return null;
    }
    return {
      model: model({ baseURL: saved.baseUrl, apiKey: key }),
      models: { fast: saved.modelFast, deep: saved.modelDeep ?? saved.modelFast },
    };
  };
}

export function ownCoach(deps: OwnCoachDeps): OwnCoach {
  const own = ownCoachModel(deps);
  return async (accountId) => {
    const found = await own(accountId);
    return found && deps.coach.withOwnKey(found.model, found.models);
  };
}

/** The coach for this request: the account's own key when it has one, else the shared one. */
export async function coachFor(
  request: { account?: SessionAccount | null },
  shared: Coach,
  own: OwnCoach | null | undefined,
): Promise<{ service: Coach; own: boolean }> {
  const mine = request.account && own ? await own(request.account.id) : null;
  return mine ? { service: mine, own: true } : { service: shared, own: false };
}
