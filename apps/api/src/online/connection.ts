import { createHash, timingSafeEqual } from 'node:crypto';
import type { AccountRepo } from '@sparring/db';
import type { Fetch } from '@sparring/import';
import type { OnlineConnectionView } from '@sparring/shared';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { oauthSecrets } from '../auth/oauth.js';
import { pageLanguage, sendPage } from '../browserPage.js';
import type { OnlineSync } from './sync.js';
import { sealedFile, type SealedFile } from '../sealedFile.js';

const onlineAccountSchema = z.object({
  token: z.string().min(1),
  accountId: z.uuid(),
  name: z.string().nullable(),
});

/** The account on the website that the desktop app acts for. */
export type OnlineAccount = z.infer<typeof onlineAccountSchema>;

export const onlineAccountFile = (path: string, key: Buffer): SealedFile<OnlineAccount> =>
  sealedFile(path, key, 'online', onlineAccountSchema);

export interface OnlineDeps {
  connection: SealedFile<OnlineAccount>;
  accounts: Pick<AccountRepo, 'ensure' | 'players'>;
  sync: OnlineSync;
  /** The website, e.g. `https://sparring.example`. */
  siteUrl: string;
  /** Where the browser finds this API: the website only sends it back to 127.0.0.1. */
  port: number;
  computer: string;
  /** Known to the app's own window only, which opens `/online/enter` with it at each start. */
  windowKey: string;
  webOrigin: string;
  fetch: Fetch;
  now?: () => number;
}

const PENDING_MS = 10 * 60_000;
const TIMEOUT_MS = 10_000;

const PAGES = {
  en: {
    connected: 'Your Sparring account is connected. You can go back to the app.',
    failed: 'Your account was not connected. Go back to the Sparring app and try again.',
  },
  fr: {
    connected: 'Ton compte Sparring est connecté. Tu peux revenir dans l’application.',
    failed: 'Ton compte n’a pas été connecté. Reviens dans l’application Sparring et réessaie.',
  },
};

const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * Connects the desktop app to the player's account on the website. Other programs and users of
 * this computer can reach this API, so only the app's own window may act for that account.
 */
export const onlineRoutes: FastifyPluginAsync<OnlineDeps> = async (app, deps) => {
  const { connection } = deps;
  const now = deps.now ?? Date.now;
  const windowKey = digest(deps.windowKey);
  const pending = new Map<string, { verifier: string; expiresAt: number }>();
  let finishing = 0;
  let disconnects = 0;
  const dropExpired = () => {
    for (const [key, value] of pending) if (value.expiresAt <= now()) pending.delete(key);
  };
  const fromWindow = (request: FastifyRequest) => !!request.session.window;
  // On a best effort, and never waited for: offline, the token is still forgotten here.
  const revoke = (token: string) =>
    void deps
      .fetch(`${deps.siteUrl}/api/account/apps/current`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      .catch(() => {});

  app.get<{ Querystring: { key?: string } }>('/online/enter', async (request, reply) => {
    if (timingSafeEqual(digest(String(request.query.key)), windowKey)) {
      // Regenerated so the cookie lasts from this start of the app, not from the first one.
      await request.session.regenerate(['accountId', 'epoch', 'signedInAt']);
      request.session.window = true;
    }
    return reply.redirect(deps.webOrigin);
  });

  app.get('/online/connection', async (request, reply) => {
    if (!fromWindow(request)) return reply.code(403).send({ error: 'not the app window' });
    dropExpired();
    const account = connection.current();
    const ready = deps.sync.ready();
    const players = account && ready ? await deps.accounts.players(account.accountId) : [];
    const view: OnlineConnectionView = {
      connected: !!account,
      ready,
      sync: deps.sync.view(),
      accountId: account?.accountId ?? null,
      players: players.map((player) => player.handle),
      name: account?.name ?? null,
      pending: pending.size + finishing > 0,
      site: deps.siteUrl,
    };
    return view;
  });

  app.post('/online/connection', async (request, reply) => {
    if (!fromWindow(request)) return reply.code(403).send({ error: 'not the app window' });
    const { state, verifier, challenge } = oauthSecrets();
    dropExpired();
    pending.set(state, { verifier, expiresAt: now() + PENDING_MS });
    const query = new URLSearchParams({
      challenge,
      state,
      port: String(deps.port),
      name: deps.computer,
    });
    return { url: `${deps.siteUrl}/connect-app?${query}` };
  });

  app.get('/online/callback', async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;
    const lang = pageLanguage(request);
    const started = query.state ? pending.get(query.state) : undefined;
    if (query.state) pending.delete(query.state);
    if (!started || started.expiresAt <= now() || !query.code) {
      return sendPage(reply, lang, PAGES[lang].failed);
    }
    let issued: string | null = null;
    finishing += 1;
    const before = disconnects;
    try {
      const response = await deps.fetch(`${deps.siteUrl}/api/account/apps/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: query.code, verifier: started.verifier }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`the website answered ${response.status}`);
      const account = onlineAccountSchema.parse(await response.json());
      issued = account.token;
      await deps.accounts.ensure(account.accountId);
      if (disconnects !== before) throw new Error('disconnected while signing in');
      const previous = connection.current()?.token;
      await deps.sync.disconnect();
      await connection.save(account);
      await deps.sync.resume();
      pending.clear();
      if (previous) revoke(previous);
      return sendPage(reply, lang, PAGES[lang].connected);
    } catch (err) {
      if (issued && connection.current()?.token !== issued) revoke(issued);
      request.log.warn({ err }, 'connecting the online account failed');
      return sendPage(reply, lang, PAGES[lang].failed);
    } finally {
      finishing -= 1;
    }
  });

  app.delete('/online/connection', async (request, reply) => {
    if (!fromWindow(request)) return reply.code(403).send({ error: 'not the app window' });
    pending.clear();
    disconnects += 1;
    const token = connection.current()?.token;
    if (token) revoke(token);
    await deps.sync.disconnect();
    return reply.code(204).send();
  });

  app.get('/online/players', async (request, reply) => {
    if (!fromWindow(request)) return reply.code(403).send({ error: 'not the app window' });
    try {
      return await deps.sync.players();
    } catch (err) {
      request.log.warn({ err }, 'reading the online players failed');
      return reply.code(502).send({ error: 'the website is not answering' });
    }
  });

  /** Accepts the first sync; later, syncs now. The view tells how it goes. */
  app.post('/online/sync', async (request, reply) => {
    if (!fromWindow(request)) return reply.code(403).send({ error: 'not the app window' });
    void deps.sync
      .sync()
      .catch((err: unknown) => request.log.error({ err }, 'the online sync stopped'));
    return reply.code(202).send({ started: true });
  });
};
