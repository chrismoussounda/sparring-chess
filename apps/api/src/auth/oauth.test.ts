import { createHash } from 'node:crypto';
import type { Fetch } from '@sparring/import';
import { describe, expect, it } from 'vitest';
import { googleIdentity, googleProvider, lichessProvider, oauthSecrets } from './oauth.js';

const NOW = new Date('2026-12-04T12:00:00Z');
const finish = {
  code: 'the-code',
  verifier: 'the-verifier',
  nonce: 'n1',
  redirectUri: 'https://x/cb',
};

function idToken(claims: Record<string, unknown>) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'RS256' })}.${part({
    iss: 'https://accounts.google.com',
    aud: 'client',
    exp: NOW.getTime() / 1000 + 60,
    nonce: 'n1',
    sub: '1234',
    email: 'Ann@Example.com',
    email_verified: true,
    ...claims,
  })}.signature`;
}

function fakeFetch(handler: (url: string, init: RequestInit) => unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(input), init });
    const body = handler(String(input), init);
    return body instanceof Response ? body : Response.json(body ?? {});
  }) as Fetch;
  return Object.assign(fn, { calls });
}

const form = (init: RequestInit) => Object.fromEntries(new URLSearchParams(String(init.body)));

describe('oauth', () => {
  it('pairs each PKCE verifier with its S256 challenge', () => {
    const one = oauthSecrets();
    expect(createHash('sha256').update(one.verifier).digest('base64url')).toBe(one.challenge);
    expect(oauthSecrets().state).not.toBe(one.state);
  });

  it('checks the Google ID token claims', () => {
    const expected = { clientId: 'client', nonce: 'n1', now: NOW };
    expect(googleIdentity(idToken({}), expected)).toEqual({
      subject: '1234',
      email: 'ann@example.com',
    });
    expect(googleIdentity(idToken({ email_verified: false }), expected).email).toBeNull();
    for (const claims of [
      { aud: 'other' },
      { iss: 'https://evil.example' },
      { exp: NOW.getTime() / 1000 },
      { nonce: 'n2' },
    ]) {
      expect(() => googleIdentity(idToken(claims), expected)).toThrow();
    }
    expect(() => googleIdentity('garbage', expected)).toThrow();
  });

  it('signs in with Google by code, verifier and client secret', async () => {
    const fetchFn = fakeFetch(() => ({ id_token: idToken({}) }));
    const google = googleProvider({
      clientId: 'client',
      clientSecret: 's3',
      fetch: fetchFn,
      now: () => NOW,
    });
    const url = new URL(
      google.authorizeUrl({
        state: 'st',
        challenge: 'ch',
        nonce: 'n1',
        redirectUri: 'https://x/cb',
      }),
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'client',
      scope: 'openid email',
      state: 'st',
      nonce: 'n1',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      redirect_uri: 'https://x/cb',
    });
    expect(await google.identity(finish)).toEqual({ subject: '1234', email: 'ann@example.com' });
    expect(fetchFn.calls[0]!.url).toBe('https://oauth2.googleapis.com/token');
    expect(form(fetchFn.calls[0]!.init)).toMatchObject({
      code: 'the-code',
      code_verifier: 'the-verifier',
      client_secret: 's3',
      redirect_uri: 'https://x/cb',
    });
  });

  it('signs in with Lichess, reads the account and revokes the token', async () => {
    const fetchFn = fakeFetch((url, init) => {
      if (url.endsWith('/api/token') && init.method === 'POST') return { access_token: 'tok' };
      if (url.endsWith('/api/account')) return { id: 'mchris105', username: 'MChris105' };
      return new Response(null, { status: 204 });
    });
    const lichess = lichessProvider({ clientId: 'sparring', fetch: fetchFn });
    const url = new URL(
      lichess.authorizeUrl({
        state: 'st',
        challenge: 'ch',
        nonce: 'n1',
        redirectUri: 'https://x/cb',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://lichess.org/oauth');
    expect(url.searchParams.get('scope')).toBeNull();
    expect(await lichess.identity(finish)).toEqual({ subject: 'mchris105', email: null });
    expect(form(fetchFn.calls[0]!.init)).toMatchObject({
      client_id: 'sparring',
      code_verifier: 'the-verifier',
    });
    expect(fetchFn.calls.map((c) => [c.init.method ?? 'GET', c.url])).toEqual([
      ['POST', 'https://lichess.org/api/token'],
      ['GET', 'https://lichess.org/api/account'],
      ['DELETE', 'https://lichess.org/api/token'],
    ]);
  });

  it('fails when the provider refuses the code', async () => {
    const fetchFn = fakeFetch(() => new Response('{}', { status: 400 }));
    await expect(
      lichessProvider({ clientId: 'sparring', fetch: fetchFn }).identity(finish),
    ).rejects.toThrow();
  });
});
