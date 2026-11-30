import cors from '@fastify/cors';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthRoutes, type HealthChecks } from './routes/health.js';

export interface AppDeps {
  webOrigin: string;
  version: string;
  checks: HealthChecks;
}

export async function buildApp(deps: AppDeps, options: FastifyServerOptions = {}) {
  const app = Fastify(options);

  await app.register(cors, { origin: deps.webOrigin });
  await app.register(healthRoutes, { checks: deps.checks, version: deps.version });

  return app;
}
