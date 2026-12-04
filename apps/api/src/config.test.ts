import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgres://u:p@localhost/db', REDIS_URL: 'redis://localhost:6379' };

describe('loadConfig', () => {
  it('defaults to Claude and still reads ANTHROPIC_API_KEY', () => {
    const config = loadConfig({ ...base, ANTHROPIC_API_KEY: 'sk-ant' });
    expect(config.COACH_PROVIDER).toBe('anthropic');
    expect(config.COACH_API_KEY).toBe('sk-ant');
    expect(config.COACH_MODEL_FAST).toBe('claude-haiku-5-5');
    expect(config.COACH_MODEL_DEEP).toBe('claude-sonnet-5-5');
  });

  it('takes an OpenAI-compatible server with its own models', () => {
    const config = loadConfig({
      ...base,
      ANTHROPIC_API_KEY: 'sk-ant',
      COACH_PROVIDER: 'openai-compatible',
      COACH_BASE_URL: 'http://localhost:11434/v1',
      COACH_MODEL_FAST: 'llama3.2',
      COACH_MODEL_DEEP: 'qwen3:14b',
    });
    expect(config.COACH_API_KEY).toBeUndefined();
    expect(config.COACH_MODEL_DEEP).toBe('qwen3:14b');
  });

  it('asks for models when the provider has no defaults', () => {
    expect(() => loadConfig({ ...base, COACH_PROVIDER: 'openai-compatible' })).toThrow(
      /COACH_MODEL_FAST and COACH_MODEL_DEEP are required/,
    );
  });

  it('signs sessions with a development secret, but asks for one in production', () => {
    expect(loadConfig(base).SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(
      /SESSION_SECRET is required in production/,
    );
    const secret = 'x'.repeat(32);
    expect(loadConfig({ ...base, NODE_ENV: 'production', SESSION_SECRET: secret })).toMatchObject({
      SESSION_SECRET: secret,
    });
  });
});
