import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts a valid payload', () => {
    const payload = {
      status: 'ok',
      version: '0.0.0',
      services: { database: 'up', redis: 'up', engine: 'up' },
    };
    expect(healthResponseSchema.parse(payload)).toEqual(payload);
  });

  it('rejects an unknown status', () => {
    expect(() =>
      healthResponseSchema.parse({
        status: 'broken',
        version: '0.0.0',
        services: { database: 'up', redis: 'up', engine: 'up' },
      }),
    ).toThrow();
  });
});
