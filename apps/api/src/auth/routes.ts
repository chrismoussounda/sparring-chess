import type { Account, AccountRepo } from '@sparring/db';
import {
  changeEmailSchema,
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
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { hashToken, newToken } from '../players/repo.js';
import { savedCoachKey } from './coachKey.js';
import { accountMail, emailChangeNotice, type Mail, type Mailer, type MailKind } from './mailer.js';
import type { Passwords } from './passwords.js';
import { restartSessions, signedInRecently, startSession } from './sessions.js';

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
    | 'requestEmailChange'
    | 'confirmEmailChange'
    | 'players'
    | 'remove'
  >;
  passwords: Passwords;
  mail: Mailer;
  /** Whether accounts can save their own coach key (BYOK_ENCRYPTION_KEY is set). */
  coachKeys: boolean;
  naturalVoice: boolean;
  webOrigin: string;
  now?: () => Date;
}

const TOKEN_TTL_MS: Record<MailKind, number> = {
  verify: 86_400_000,
  reset: 3_600_000,
  email: 86_400_000,
};

export const accountRoutes: FastifyPluginAsync<AccountDeps> = async (app, deps) => {
  const { accounts, passwords } = deps;
  const now = deps.now ?? (() => new Date());

  const view = async (account: Account): Promise<AccountView> => ({
    email: account.email,
    emailVerified: account.emailVerifiedAt !== null,
    hasPassword: account.passwordHash !== null,
    google: account.googleSub !== null,
    lichess: account.lichessId,
    players: (await accounts.players(account.id)).map((p) => p.handle),
    coachKey: { available: deps.coachKeys, saved: savedCoachKey(account) },
    naturalVoice: deps.naturalVoice,
  });

  async function deliver(mail: Mail, kind: string) {
    try {
      await deps.mail(mail);
      return true;
    } catch (err) {
      app.log.error({ err, kind }, 'could not send the account mail');
      return false;
    }
  }

  const expiry = (kind: MailKind) => new Date(now().getTime() + TOKEN_TTL_MS[kind]);

  async function sendMail(account: Account, kind: 'verify' | 'reset', language: Language) {
    if (!account.email) return;
    const token = newToken();
    await accounts.addEmailToken(account.id, kind, hashToken(token), expiry(kind));
    await deliver(
      { to: account.email, ...accountMail(kind, language, deps.webOrigin, token) },
      kind,
    );
  }

  /**
   * Changing how the account signs in takes the current password or, without one, a recent
   * sign-in; sends the refusal and returns false otherwise.
   */
  async function proven(
    request: FastifyRequest,
    reply: FastifyReply,
    account: Account,
    current: string | undefined,
  ) {
    if (account.passwordHash === null) {
      if (signedInRecently(request)) return true;
      await reply.code(428).send({ error: 'sign in again first' });
      return false;
    }
    if (await passwords.verify(account.passwordHash, current ?? '')) return true;
    await reply.code(403).send({ error: 'wrong password' });
    return false;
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
    if (!(await proven(request, reply, account, body.data.current))) return reply;
    const stored = account.passwordHash;
    const hash = await passwords.hash(body.data.password);
    if (!(await accounts.replacePassword(account.id, stored, hash))) {
      return reply.code(409).send({ error: 'the password changed meanwhile' });
    }
    await restartSessions(request, account.id);
    return reply.code(204).send();
  });

  // Like signup, it says when an address is taken.
  app.put('/account/email', async (request, reply) => {
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    const body = changeEmailSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid email' });
    if (!(await proven(request, reply, account, body.data.current))) return reply;
    const email = body.data.email.toLowerCase();
    if (email === account.email || (await accounts.byEmail(email))) {
      return reply.code(409).send({ error: 'this email already has an account' });
    }
    const token = newToken();
    await accounts.requestEmailChange(account.id, email, hashToken(token), expiry('email'));
    const { language } = body.data;
    const link = { to: email, ...accountMail('email', language, deps.webOrigin, token) };
    if (!(await deliver(link, 'email'))) {
      return reply.code(502).send({ error: 'could not send the link' });
    }
    if (account.email) {
      await deliver({ to: account.email, ...emailChangeNotice(language, email) }, 'emailNotice');
    }
    return reply.code(202).send({ sent: true });
  });

  app.post('/account/email/confirm', async (request, reply) => {
    const body = verifyEmailSchema.safeParse(request.body);
    const change = body.success
      ? await accounts.confirmEmailChange(hashToken(body.data.token))
      : null;
    if (change === 'taken') {
      return reply.code(409).send({ error: 'this email already has an account' });
    }
    if (!change) return reply.code(400).send({ error: 'invalid or expired link' });
    return reply.code(204).send();
  });

  // Signup does not prove the inbox: whoever typed this address set the password. Only the
  // account's own session may verify it; a reset proves the inbox instead.
  app.post('/account/verify', async (request, reply) => {
    const body = verifyEmailSchema.safeParse(request.body);
    const account = await current(request);
    if (!account) return reply.code(401).send({ error: 'not signed in' });
    const accountId = body.success
      ? await accounts.takeEmailToken(hashToken(body.data.token), 'verify', account.id)
      : null;
    if (!accountId) {
      return reply.code(400).send({ error: 'invalid or expired link' });
    }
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
