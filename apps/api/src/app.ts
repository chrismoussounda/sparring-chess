import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyServerOptions } from 'fastify';
import type { PlayEngine } from './play/engine.js';
import { playRoutes } from './play/routes.js';
import { SessionStore } from './play/store.js';
import { healthRoutes, type HealthChecks } from './routes/health.js';

export interface AppDeps {
  webOrigin: string;
  version: string;
  checks: HealthChecks;
  engine: PlayEngine | null;
  sessions?: SessionStore;
}

export async function buildApp(deps: AppDeps, options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  await app.register(cors, { origin: deps.webOrigin });
  await app.register(websocket, { options: { maxPayload: 16 * 1024 } });
  await app.register(healthRoutes, { checks: deps.checks, version: deps.version });
  await app.register(playRoutes, {
    engine: deps.engine,
    store: deps.sessions ?? new SessionStore(),
  });

  return app;
}
