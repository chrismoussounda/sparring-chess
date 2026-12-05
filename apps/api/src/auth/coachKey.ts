import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { anthropicModel, DEFAULT_COACH_MODELS, type Coach, type CoachModel } from '@sparring/coach';
import type { AccountRepo } from '@sparring/db';
import type { FastifyBaseLogger } from 'fastify';
import type { SessionAccount } from './sessions.js';

const VERSION = 'v1';
const b64 = (bytes: Buffer) => bytes.toString('base64url');

/** AES-256-GCM, bound to the account: a sealed key copied onto another account does not open. */
export function sealCoachKey(key: string, secret: Buffer, accountId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(Buffer.from(accountId));
  const sealed = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  return [VERSION, b64(iv), b64(cipher.getAuthTag()), b64(sealed)].join('.');
}

/** Null when the value was sealed with another secret, for another account, or changed. */
export function openCoachKey(sealed: string, secret: Buffer, accountId: string): string | null {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== VERSION || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', secret, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(accountId));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export const coachKeyHint = (key: string) => key.slice(-4);

/** Own keys always go to Anthropic, whichever provider the server's own coach uses. */
export const OWN_KEY_MODELS = DEFAULT_COACH_MODELS.anthropic!;

export type OwnCoach = (accountId: string) => Promise<Coach | null>;

export interface OwnCoachDeps {
  accounts: Pick<AccountRepo, 'byId'>;
  secret: Buffer;
  coach: Coach;
  model?: (apiKey: string) => CoachModel;
  log: FastifyBaseLogger;
}

export function ownCoach(deps: OwnCoachDeps): OwnCoach {
  const { accounts, secret, coach, model = anthropicModel } = deps;
  // deps.log is read when needed: the server passes a getter for a logger made later.
  return async (accountId) => {
    const sealed = await accounts.byId(accountId).then(
      (account) => account?.coachKey,
      (err: unknown) => void deps.log.warn({ err }, 'could not read the coach key'),
    );
    if (!sealed) return null;
    const key = openCoachKey(sealed, secret, accountId);
    if (!key) {
      deps.log.warn(
        { accountId },
        'could not open the coach key: was BYOK_ENCRYPTION_KEY changed?',
      );
      return null;
    }
    return coach.withOwnKey(model(key), OWN_KEY_MODELS);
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
