import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { WEB_HEADERS } from './web.js';

const up = () => Promise.resolve();
const INDEX = '<!doctype html><title>Sparring</title>';

let dir: string;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'sparring-web-'));
  writeFileSync(join(dir, 'index.html'), INDEX);
  writeFileSync(join(dir, 'robots.txt'), 'User-agent: *');
  writeFileSync(join(dir, 'sw.js'), 'precache()');
  writeFileSync(join(dir, 'registerSW.js'), 'navigator.serviceWorker.register("/sw.js")');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  app = await buildApp({
    webOrigin: 'http://127.0.0.1:3000',
    version: 'test',
    checks: { database: up, engine: up },
    engine: null,
    web: { dir },
  });
});

afterAll(async () => {
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

const get = (url: string) => app.inject({ method: 'GET', url });

describe('web build served by the API', () => {
  it('mounts the API under /api', async () => {
    const response = await get('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok' });
    expect(response.headers['cross-origin-opener-policy']).toBeUndefined();
  });

  it('keeps an unknown API route a JSON 404', async () => {
    const response = await get('/api/nothing');
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });

  it('serves the app at the root with the production headers', async () => {
    const response = await get('/');
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe(INDEX);
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.headers).toMatchObject(WEB_HEADERS);
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });

  it('falls back to the app for pages', async () => {
    for (const url of ['/play', '/players/ann/games?tab=all', '/health']) {
      const response = await get(url);
      expect(response.statusCode).toBe(200);
      expect(response.body).toBe(INDEX);
      expect(response.headers['cache-control']).toBe('no-cache');
      expect(response.headers).toMatchObject(WEB_HEADERS);
    }
  });

  it('caches hashed assets for good and other files not at all', async () => {
    const asset = await get('/assets/index-abc123.js');
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(asset.headers).toMatchObject(WEB_HEADERS);
    const robots = await get('/robots.txt');
    expect(robots.body).toBe('User-agent: *');
    expect(robots.headers['cache-control']).toBe('no-cache');
  });

  it('replaces the service worker of the build with one that removes itself', async () => {
    const worker = await get('/sw.js');
    expect(worker.statusCode).toBe(200);
    expect(worker.headers['content-type']).toContain('text/javascript');
    expect(worker.headers['cache-control']).toBe('no-cache');
    expect(worker.body).toContain('registration.unregister()');
    expect(worker.body).not.toContain('precache');
    const register = await get('/registerSW.js');
    expect(register.statusCode).toBe(200);
    expect(register.body).toBe('');
  });

  it('keeps a missing file a 404', async () => {
    for (const url of ['/assets/gone.js', '/stockfish/sf.wasm', '/piece/cburnett/wK.svg']) {
      const response = await get(url);
      expect(response.statusCode).toBe(404);
      expect(response.headers).toMatchObject(WEB_HEADERS);
    }
  });

  it('does not answer other methods with the app', async () => {
    const response = await app.inject({ method: 'POST', url: '/play' });
    expect(response.statusCode).toBe(404);
  });
});
