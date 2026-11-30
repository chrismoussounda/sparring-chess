import { healthResponseSchema } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';

const up = () => Promise.resolve();
const down = () => Promise.reject(new Error('unreachable'));

async function getHealth(checks: { database: () => Promise<void>; redis: () => Promise<void> }) {
  const app = await buildApp({ webOrigin: 'http://localhost:5173', version: 'test', checks });
  const response = await app.inject({ method: 'GET', url: '/health' });
  await app.close();
  return response;
}

describe('GET /health', () => {
  it('returns 200 when every service is up', async () => {
    const response = await getHealth({ database: up, redis: up });
    expect(response.statusCode).toBe(200);
    expect(healthResponseSchema.parse(response.json())).toEqual({
      status: 'ok',
      version: 'test',
      services: { database: 'up', redis: 'up' },
    });
  });

  it('returns 503 and names the failing service', async () => {
    const response = await getHealth({ database: up, redis: down });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      status: 'degraded',
      services: { database: 'up', redis: 'down' },
    });
  });
});
