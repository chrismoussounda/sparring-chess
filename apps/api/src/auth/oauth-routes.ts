import type { AccountRepo } from '@sparring/db';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { oauthSecrets, type OAuthProvider } from './oauth.js';
import { startSession } from './sessions.js';

export interface OAuthDeps {
  accounts: Pick<AccountRepo, 'byId' | 'signInWith' | 'link' | 'unlink'>;
  providers: OAuthProvider[];
  /** Where the browser reaches the API, e.g. `${WEB_ORIGIN}/api` behind the web proxy. */
  apiUrl: string;
  webOrigin: string;
  now?: () => Date;
}

const PENDING_MS = 10 * 60_000;

const SUBJECT = { google: 'googleSub', lichess: 'lichessId' } as const;

export type OAuthError = 'cancelled' | 'expired' | 'failed' | 'taken' | 'unverified';

export const oauthRoutes: FastifyPluginAsync<OAuthDeps> = async (app, deps) => {
  const { accounts } = deps;
  const now = deps.now ?? (() => new Date());
  const back = (reply: FastifyReply, query: Record<string, string>) =>
    reply.redirect(`${deps.webOrigin}/account?${new URLSearchParams(query)}`);

  // Google is offered only where it is configured; the web shows the buttons this lists.
  app.get('/account/providers', async () => deps.providers.map((p) => p.name));

  // Any provider can be unlinked, even one this server no longer offers.
  for (const name of ['google', 'lichess'] as const) {
    app.delete(`/account/${name}`, async (request, reply) => {
      const accountId = request.account?.id;
      if (!accountId) return reply.code(401).send({ error: 'not signed in' });
      if (!(await accounts.unlink(accountId, name))) {
        return reply.code(409).send({ error: 'the last way to sign in' });
      }
      return reply.code(204).send();
    });
  }

  for (const provider of deps.providers) {
    const redirectUri = `${deps.apiUrl}/account/${provider.name}/callback`;

    // Signed in, it links the provider to the account; otherwise it signs in with it.
    app.get(`/account/${provider.name}/start`, async (request, reply) => {
      const { state, nonce, verifier, challenge } = oauthSecrets();
      request.session.oauth = {
        provider: provider.name,
        state,
        nonce,
        verifier,
        accountId: request.account?.id ?? null,
        expiresAt: now().getTime() + PENDING_MS,
      };
      return reply.redirect(provider.authorizeUrl({ state, challenge, nonce, redirectUri }));
    });

    // The provider sends the browser here cross-site, so the sessions plugin sets no account:
    // the pending sign-in in the session says who started it.
    app.get(`/account/${provider.name}/callback`, async (request, reply) => {
      const query = request.query as Record<string, string | undefined>;
      const pending = request.session.oauth;
      request.session.oauth = undefined;
      const fail = (error: OAuthError) => back(reply, { provider: provider.name, error });

      if (
        !pending ||
        pending.provider !== provider.name ||
        pending.state !== query.state ||
        pending.expiresAt <= now().getTime()
      ) {
        return fail('expired');
      }
      if (query.error || !query.code) return fail('cancelled');

      let identity;
      try {
        identity = await provider.identity({
          code: query.code,
          verifier: pending.verifier,
          nonce: pending.nonce,
          redirectUri,
        });
      } catch (err) {
        request.log.warn({ err, provider: provider.name }, 'oauth sign-in failed');
        return fail('failed');
      }

      if (pending.accountId && request.session.accountId === pending.accountId) {
        const account = await accounts.byId(pending.accountId);
        // Its own provider again: the account proves itself, as for a sign-in.
        if (account && account[SUBJECT[provider.name]] === identity.subject) {
          request.session.signedInAt = Date.now();
          return back(reply, { confirmed: provider.name });
        }
        // Anyone can sign up with someone else's email: a provider linked before the address is
        // proven would outlive its owner's password reset.
        if (account?.email && !account.emailVerifiedAt) return fail('unverified');
        const linked = await accounts.link(pending.accountId, provider.name, identity.subject);
        return linked ? back(reply, { linked: provider.name }) : fail('taken');
      }
      const account = await accounts.signInWith(provider.name, identity.subject, identity.email);
      await startSession(request, account.id);
      return back(reply, { signedIn: provider.name });
    });
  }
};
