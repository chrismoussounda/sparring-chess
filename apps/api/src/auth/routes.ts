import type { Account, AccountRepo } from '@sparring/db';
import {
  changePasswordSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  resetRequestSchema,
  signInSchema,
  signUpSchema,
  verifyEmailSchema,
  type AccountView,
  type Language,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { hashToken, newToken } from '../players/repo.js';
import { accountMail, type Mailer, type MailKind } from './mailer.js';
import type { Passwords } from './passwords.js';
import { restartSessions, startSession } from './sessions.js';

export interface AccountDeps {
  accounts: Pick<
    AccountRepo,
    | 'createWithPassword'
    | 'byEmail'
    | 'byId'
    | 'setPassword'
    | 'replacePassword'
    | 'markEmailVerified'
    | 'takeOver'
    | 'addEmailToken'
    | 'takeEmailToken'
    | 'players'
    | 'remove'
  >;
  passwords: Passwords;
  mail: Mailer;
  /** Whether accounts can save their own Anthropic key (BYOK_ENCRYPTION_KEY is set). */
  coachKeys: boolean;
  webOrigin: string;
  now?: () => Date;
}

const TOKEN_TTL_MS: Record<MailKind, number> = { verify: 86_400_000, reset: 3_600_000 };

export const accountRoutes: FastifyPluginAsync<AccountDeps> = async (app, deps) => {
  const { accounts, passwords } = deps;
  const now = deps.now ?? (() => new Date());

  const view = async (account: Account): Promise<AccountView> => ({
    email: account.email,
    emailVerified: account.emailVerifiedAt !== null,
    hasPassword: account.passwordHash !== null,
    google: account.googleSub !== null,
    lichess: account.lichessId,
    players: (await accounts.players(account.id)).map((p) => p.chesscomUsername),
    coachKey: { available: deps.coachKeys, hint: account.coachKey ? account.coachKeyHint : null },
  });

  async function sendMail(account: Account, kind: MailKind, language: Language) {
    if (!account.email) return;
    const token = newToken();
    const expiresAt = new Date(now().getTime() + TOKEN_TTL_MS[kind]);
    await accounts.addEmailToken(account.id, kind, hashToken(token), expiresAt);
    try {
      await deps.mail({ to: account.email, ...accountMail(kind, language, deps.webOrigin, token) });
    } catch (err) {
      app.log.error({ err, kind }, 'could not send the account mail');
    }
  }

  async function current(request: FastifyRequest) {
    const id = request.account?.id;
    return id ? accounts.byId(id) : null;
  }

  app.post('/account/signup', async (request, reply) => {
    const body = signUpSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid email or password' });
    const { email, password, language } = body.data;
    const account = await accounts.createWithPassword(email, await passwords.hash(password));
    if (!account) return reply.code(409).send({ error: 'this email already has an account' });
    await startSession(request, account.id);
    await sendMail(account, 'verify', language);
    return reply.code(201).send(await view(account));
  });

  app.post('/account/signin', async (request, reply) => {
    const body = signInSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid email or password' });
    const account = await accounts.byEmail(body.data.email);
    if (!(await passwords.verify(account?.passwordHash ?? null, body.data.password))) {
      return reply.code(401).send({ error: 'wrong email or password' });
    }
    await startSession(request, account!.id);
    return view(account!);
  });

  app.post('/account/signout', async (request, reply) => {
    await request.session.destroy();
    return reply.code(204).send();
  });

  app.get('/account', async (request, reply) => {
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    return view(account);
  });

  // The chess.com players stay; they go back to their device tokens.
  app.delete('/account', async (request, reply) => {
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    await accounts.remove(account.id);
    await request.server.sessionEpochs.bump(account.id);
    await request.session.destroy();
    return reply.code(204).send();
  });

  // Signs the other sessions out, as a reset does: whoever had the old password may be one.
  app.put('/account/password', async (request, reply) => {
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    const body = changePasswordSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid password' });
    if (!account.email) return reply.code(409).send({ error: 'the account has no email' });
    const stored = account.passwordHash;
    if (stored !== null && !(await passwords.verify(stored, body.data.current ?? ''))) {
      return reply.code(403).send({ error: 'wrong password' });
    }
    const hash = await passwords.hash(body.data.password);
    if (!(await accounts.replacePassword(account.id, stored, hash))) {
      return reply.code(409).send({ error: 'the password changed meanwhile' });
    }
    await restartSessions(request, account.id);
    return reply.code(204).send();
  });

  app.post('/account/verify', async (request, reply) => {
    const body = verifyEmailSchema.safeParse(request.body);
    const accountId = body.success
      ? await accounts.takeEmailToken(hashToken(body.data.token), 'verify')
      : null;
    if (!accountId) return reply.code(400).send({ error: 'invalid or expired link' });
    await accounts.markEmailVerified(accountId);
    return reply.code(204).send();
  });

  app.post('/account/verify/resend', async (request, reply) => {
    const body = resendVerificationSchema.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid language' });
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    if (account.emailVerifiedAt) return reply.code(204).send();
    await sendMail(account, 'verify', body.data.language);
    return reply.code(202).send({ sent: true });
  });

  // Always 202, so the form gives nothing away. Signup still says an email is taken: it signs in
  // straight away, so it cannot hide it (rate limits slow down anyone testing emails).
  app.post('/account/reset/request', async (request, reply) => {
    const body = resetRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid email' });
    const account = await accounts.byEmail(body.data.email);
    if (account) await sendMail(account, 'reset', body.data.language);
    return reply.code(202).send({ sent: true });
  });

  app.post('/account/reset', async (request, reply) => {
    const body = resetPasswordSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid link or password' });
    const accountId = await accounts.takeEmailToken(hashToken(body.data.token), 'reset');
    if (!accountId) return reply.code(400).send({ error: 'invalid or expired link' });
    await accounts.setPassword(accountId, await passwords.hash(body.data.password));
    await accounts.takeOver(accountId);
    await restartSessions(request, accountId);
    return reply.code(204).send();
  });
};
