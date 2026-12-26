import { readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import type { PlayerRepo } from '@sparring/db';
import { USER_AGENT, type Fetch } from '@sparring/import';
import type { LichessConnectionView } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';
import { oauthSecrets } from '../auth/oauth.js';
import { seal, unseal } from '../sealed.js';

/** The Lichess account whose token the explorer uses on this device. */
export interface LichessConnection {
  token(): string | null;
  username(): string | null;
  save(token: string, username: string): Promise<void>;
  clear(): Promise<void>;
  /** Clears only while `token` is still the one in use: another may have replaced it. */
  forget(token: string): Promise<void>;
}

const stored = z.object({ token: z.string().min(1), username: z.string().min(1) });

const OWNER = 'lichess';

/** Kept sealed in a file: the desktop app holds the key in the system keychain. */
export function fileConnection(path: string, key: Buffer): LichessConnection {
  let current: z.infer<typeof stored> | null = null;
  try {
    current = stored.parse(JSON.parse(unseal(readFileSync(path, 'utf8'), key, OWNER) ?? ''));
  } catch {
    current = null;
  }
  // One file operation at a time: a late delete must not take the token saved after it.
  let last: Promise<void> = Promise.resolve();
  const inOrder = (operation: () => Promise<void>) => (last = last.then(operation, operation));
  const clear = () => {
    current = null;
    return inOrder(() => rm(path, { force: true }));
  };
  return {
    token: () => current?.token ?? null,
    username: () => current?.username ?? null,
    async save(token, username) {
      const before = current;
      const next = { token, username };
      current = next;
      try {
        await inOrder(() =>
          writeFile(path, seal(JSON.stringify(next), key, OWNER), { mode: 0o600 }),
        );
      } catch (err) {
        if (current === next) current = before;
        throw err;
      }
    },
    clear,
    forget: async (token) => {
      if (current?.token === token) await clear();
    },
  };
}

export interface LichessConnectionDeps {
  connection: LichessConnection;
  players: Pick<PlayerRepo, 'tokenOwner'>;
  /** Where the browser reaches the API, e.g. `${WEB_ORIGIN}/api`. */
  apiUrl: string;
  clientId: string;
  fetch: Fetch;
  origin?: string;
  now?: () => number;
}

const PENDING_MS = 10 * 60_000;
const TIMEOUT_MS = 10_000;

const PAGES = {
  en: {
    connected: (name: string) => `Lichess account ${name} connected. You can go back to Sparring.`,
    failed: 'Lichess was not connected. Go back to Sparring and try again.',
  },
  fr: {
    connected: (name: string) => `Compte Lichess ${name} connecté. Tu peux revenir dans Sparring.`,
    failed: 'Lichess n’a pas été connecté. Reviens dans Sparring et réessaie.',
  },
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (lang: 'en' | 'fr', text: string) =>
  `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>Sparring</title>` +
  `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem">` +
  `<p>${escape(text)}</p></body></html>`;

/**
 * Connects the desktop app to a Lichess account, whose token the opening explorer needs. The
 * sign-in happens in the system browser, which shares no cookie with the app: the pending
 * sign-in is kept here, for the one user of this local API.
 */
export const lichessConnectionRoutes: FastifyPluginAsync<LichessConnectionDeps> = async (
  app,
  deps,
) => {
  const { connection } = deps;
  const origin = deps.origin ?? 'https://lichess.org';
  const now = deps.now ?? Date.now;
  const redirectUri = `${deps.apiUrl}/lichess/connection/callback`;
  const pending = new Map<string, { verifier: string; expiresAt: number }>();
  let finishing = 0;
  let disconnects = 0;
  const dropExpired = () => {
    for (const [key, value] of pending) if (value.expiresAt <= now()) pending.delete(key);
  };
  // On a best effort, and never waited for: offline, the token is still forgotten here.
  const revoke = (token: string) =>
    void deps
      .fetch(`${origin}/api/token`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      .catch(() => {});

  app.get('/lichess/connection', async () => {
    dropExpired();
    const view: LichessConnectionView = {
      username: connection.username(),
      pending: pending.size + finishing > 0,
    };
    return view;
  });

  app.post('/lichess/connection', async (request, reply) => {
    if (!(await editorOf(deps.players, request))) {
      return reply.code(401).send({ error: 'this device has no player' });
    }
    const { state, verifier, challenge } = oauthSecrets();
    dropExpired();
    pending.set(state, { verifier, expiresAt: now() + PENDING_MS });
    const url = `${origin}/oauth?${new URLSearchParams({
      response_type: 'code',
      client_id: deps.clientId,
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })}`;
    return { url };
  });

  app.get('/lichess/connection/callback', async (request, reply) => {
    const query = request.query as Record<string, string | undefined>;
    const lang = request.headers['accept-language']?.startsWith('fr') ? 'fr' : 'en';
    const done = (text: string) => reply.type('text/html').send(page(lang, text));
    const started = query.state ? pending.get(query.state) : undefined;
    if (query.state) pending.delete(query.state);
    if (!started || started.expiresAt <= now() || query.error || !query.code) {
      return done(PAGES[lang].failed);
    }
    let issued: string | null = null;
    finishing += 1;
    const before = disconnects;
    try {
      const response = await deps.fetch(`${origin}/api/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT,
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: query.code,
          code_verifier: started.verifier,
          redirect_uri: redirectUri,
          client_id: deps.clientId,
        }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`lichess token answered ${response.status}`);
      const { access_token: token } = z
        .object({ access_token: z.string().min(1) })
        .parse(await response.json());
      issued = token;
      const account = await deps.fetch(`${origin}/api/account`, {
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!account.ok) throw new Error(`lichess account answered ${account.status}`);
      const { username } = z.object({ username: z.string().min(1) }).parse(await account.json());
      if (disconnects !== before) throw new Error('disconnected while signing in');
      const previous = connection.token();
      await connection.save(token, username);
      pending.clear();
      if (previous && previous !== token) revoke(previous);
      return done(PAGES[lang].connected(username));
    } catch (err) {
      // A token Lichess issued and the app does not keep would stay valid there for a year.
      if (issued && connection.token() !== issued) revoke(issued);
      request.log.warn({ err }, 'connecting Lichess failed');
      return done(PAGES[lang].failed);
    } finally {
      finishing -= 1;
    }
  });

  // Asks for no player: the account stays connected when the device's player is deleted.
  app.delete('/lichess/connection', async (_request, reply) => {
    pending.clear();
    disconnects += 1;
    const token = connection.token();
    if (token) revoke(token);
    await connection.clear();
    return reply.code(204).send();
  });
};
