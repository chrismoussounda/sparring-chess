import { relative, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyRequest } from 'fastify';

export interface WebOptions {
  dir: string;
}

export const API_PREFIX = '/api';

/** The same headers infra/Caddyfile sets, without HSTS: the page is served over plain http. */
export const WEB_HEADERS = {
  // The multi-threaded browser engine needs a cross-origin isolated page.
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'content-security-policy': "frame-ancestors 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
};

// A missing file under these must stay a 404: only pages fall back to the app.
const FILE_DIRS = ['/assets/', '/stockfish/', '/piece/', '/board/', '/sound/', '/icons/'];

/**
 * A service worker answers from its own copy of the web build, so an updated app would open on the
 * version before. Browsers fetch /sw.js again on each visit: this one takes the place of a worker
 * an earlier version left, then removes itself.
 */
const REMOVE_WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' })) {
        client.navigate(client.url);
      }
    })(),
  );
});
`;

const pathOf = (request: FastifyRequest) => request.url.split('?')[0] ?? '/';

const isApi = (path: string) => path === API_PREFIX || path.startsWith(`${API_PREFIX}/`);

function isPage(request: FastifyRequest) {
  const path = pathOf(request);
  return (
    (request.method === 'GET' || request.method === 'HEAD') &&
    !isApi(path) &&
    !FILE_DIRS.some((dir) => path.startsWith(dir))
  );
}

/** Serves the web build at the root, as Caddy does in production. */
export async function registerWeb(app: FastifyInstance, { dir }: WebOptions) {
  const root = resolve(dir);
  app.addHook('onSend', async (request, reply, payload) => {
    if (!isApi(pathOf(request))) reply.headers(WEB_HEADERS);
    return payload;
  });
  for (const [url, script] of [
    ['/sw.js', REMOVE_WORKER],
    ['/registerSW.js', ''],
  ] as const) {
    app.get(url, (_request, reply) =>
      reply.header('cache-control', 'no-cache').type('text/javascript').send(script),
    );
  }
  await app.register(fastifyStatic, {
    root,
    cacheControl: false,
    setHeaders: (reply, file) => {
      const hashed = relative(root, file).startsWith(`assets${sep}`);
      reply.header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
  app.setNotFoundHandler((request, reply) => {
    if (isPage(request)) return reply.sendFile('index.html');
    return reply.code(404).send({
      message: `Route ${request.method}:${request.url} not found`,
      error: 'Not Found',
      statusCode: 404,
    });
  });
}
