import type { HealthResponse, ServiceStatus } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';

export interface HealthChecks {
  database: () => Promise<void>;
  redis: () => Promise<void>;
}

async function probe(check: () => Promise<void>): Promise<ServiceStatus> {
  try {
    await check();
    return 'up';
  } catch {
    return 'down';
  }
}

export const healthRoutes: FastifyPluginAsync<{ checks: HealthChecks; version: string }> = async (
  app,
  { checks, version },
) => {
  app.get('/health', async (_request, reply) => {
    const [database, redis] = await Promise.all([probe(checks.database), probe(checks.redis)]);
    const ok = database === 'up' && redis === 'up';
    const body: HealthResponse = {
      status: ok ? 'ok' : 'degraded',
      version,
      services: { database, redis },
    };
    return reply.code(ok ? 200 : 503).send(body);
  });
};
