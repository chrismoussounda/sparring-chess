import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';

const env = {
  REDIS_URL: 'redis://localhost:6379',
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
};

describe('loadConfig', () => {
  it('analyses imported games at depth 14 by default', () => {
    expect(loadConfig(env).ANALYSIS_DEPTH).toBe(14);
  });

  it('takes the depth from the environment', () => {
    expect(loadConfig({ ...env, ANALYSIS_DEPTH: '18' }).ANALYSIS_DEPTH).toBe(18);
  });
});
