import { createHash, randomBytes } from 'node:crypto';
import type { AccountProvider } from '@sparring/db';
import { USER_AGENT, type Fetch } from '@sparring/import';
import { z } from 'zod';

export interface OAuthStart {
  state: string;
  challenge: string;
  nonce: string;
  redirectUri: string;
}

export interface OAuthFinish {
  code: string;
  verifier: string;
  nonce: string;
  redirectUri: string;
}

/** `email` only when the provider verified it. */
export interface OAuthIdentity {
  subject: string;
  email: string | null;
}

export interface OAuthProvider {
  name: AccountProvider;
  authorizeUrl(start: OAuthStart): string;
  identity(finish: OAuthFinish): Promise<OAuthIdentity>;
}

const random = () => randomBytes(32).toString('base64url');

/** A PKCE verifier with its S256 challenge, plus the state and nonce of one sign-in. */
export function oauthSecrets() {
  const verifier = random();
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { state: random(), nonce: random(), verifier, challenge };
}

async function postForm(fetchFn: Fetch, url: string, form: Record<string, string>) {
  const response = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: new URLSearchParams(form).toString(),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const idTokenSchema = z.object({
  iss: z.string(),
  aud: z.string(),
  exp: z.number(),
  nonce: z.string().optional(),
  sub: z.string().min(1),
  email: z.string().optional(),
  email_verified: z.boolean().optional(),
});

// The ID token comes straight from Google's token endpoint over TLS with our client secret, so
// OpenID Connect lets TLS stand in for the signature check; the claims are still checked.
export function googleIdentity(
  idToken: string,
  expected: { clientId: string; nonce: string; now: Date },
): OAuthIdentity {
  const payload = idToken.split('.')[1];
  if (!payload) throw new Error('malformed ID token');
  const claims = idTokenSchema.parse(JSON.parse(Buffer.from(payload, 'base64url').toString()));
  if (!GOOGLE_ISSUERS.includes(claims.iss)) throw new Error('ID token from another issuer');
  if (claims.aud !== expected.clientId) throw new Error('ID token for another client');
  if (claims.exp * 1000 <= expected.now.getTime()) throw new Error('expired ID token');
  if (claims.nonce !== expected.nonce) throw new Error('ID token nonce mismatch');
  return {
    subject: claims.sub,
    email: claims.email && claims.email_verified ? claims.email.toLowerCase() : null,
  };
}

export function googleProvider(options: {
  clientId: string;
  clientSecret: string;
  fetch: Fetch;
  now?: () => Date;
}): OAuthProvider {
  const now = options.now ?? (() => new Date());
  return {
    name: 'google',
    authorizeUrl: ({ state, challenge, nonce, redirectUri }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        response_type: 'code',
        client_id: options.clientId,
        redirect_uri: redirectUri,
        scope: 'openid email',
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      })}`,
    async identity({ code, verifier, nonce, redirectUri }) {
      const body = z.object({ id_token: z.string() }).parse(
        await postForm(options.fetch, 'https://oauth2.googleapis.com/token', {
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          client_id: options.clientId,
          client_secret: options.clientSecret,
        }),
      );
      return googleIdentity(body.id_token, { clientId: options.clientId, nonce, now: now() });
    },
  };
}

// Lichess needs no registered client: any id works, and PKCE stands in for a secret. With no
// scope the token only reads the account, and it is revoked once read.
export function lichessProvider(options: {
  clientId: string;
  fetch: Fetch;
  origin?: string;
}): OAuthProvider {
  const origin = options.origin ?? 'https://lichess.org';
  return {
    name: 'lichess',
    authorizeUrl: ({ state, challenge, redirectUri }) =>
      `${origin}/oauth?${new URLSearchParams({
        response_type: 'code',
        client_id: options.clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      })}`,
    async identity({ code, verifier, redirectUri }) {
      const { access_token: token } = z.object({ access_token: z.string() }).parse(
        await postForm(options.fetch, `${origin}/api/token`, {
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          client_id: options.clientId,
        }),
      );
      const headers = { Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT };
      const response = await options.fetch(`${origin}/api/account`, { headers });
      if (!response.ok) throw new Error(`lichess account answered ${response.status}`);
      const account = z.object({ id: z.string().min(1) }).parse(await response.json());
      await options.fetch(`${origin}/api/token`, { method: 'DELETE', headers }).catch(() => {});
      return { subject: account.id, email: null };
    },
  };
}
