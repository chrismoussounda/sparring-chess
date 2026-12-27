import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgres://u:p@localhost/db' };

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
    const production = { ...base, NODE_ENV: 'production', TRUST_PROXY: 'loopback' };
    expect(() => loadConfig(production)).toThrow(/SESSION_SECRET is required in production/);
    const secret = 'x'.repeat(32);
    expect(loadConfig({ ...production, SESSION_SECRET: secret })).toMatchObject({
      SESSION_SECRET: secret,
    });
  });

  it('reaches the API through the web proxy unless told otherwise', () => {
    expect(loadConfig(base).API_PUBLIC_URL).toBe('http://localhost:5173/api');
    expect(loadConfig({ ...base, API_PUBLIC_URL: 'https://api.example.com' }).API_PUBLIC_URL).toBe(
      'https://api.example.com',
    );
  });

  it('reads the BYOK key as 32 bytes, and only as 64 hex characters', () => {
    expect(loadConfig(base).BYOK_ENCRYPTION_KEY).toBeUndefined();
    const key = loadConfig({ ...base, BYOK_ENCRYPTION_KEY: 'ab'.repeat(32) }).BYOK_ENCRYPTION_KEY;
    expect(key).toEqual(Buffer.alloc(32, 0xab));
    expect(() => loadConfig({ ...base, BYOK_ENCRYPTION_KEY: 'secret' })).toThrow(/64 hex/);
  });

  it('takes the Google client id and secret together or not at all', () => {
    expect(() => loadConfig({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/go together/);
    expect(
      loadConfig({ ...base, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }),
    ).toMatchObject({ GOOGLE_CLIENT_ID: 'id', LICHESS_CLIENT_ID: 'sparring' });
  });

  it('takes the Lichess token file and its key together or not at all', () => {
    const file = { ...base, LICHESS_TOKEN_FILE: 'lichess.token' };
    expect(() => loadConfig(file)).toThrow(/go together/);
    expect(loadConfig({ ...file, LICHESS_TOKEN_KEY: 'ab'.repeat(32) }).LICHESS_TOKEN_KEY).toEqual(
      Buffer.alloc(32, 0xab),
    );
  });

  it('takes the settings of the online account together or not at all', () => {
    const online = {
      ONLINE_URL: 'https://site.test',
      ONLINE_TOKEN_FILE: 'online.token',
      ONLINE_TOKEN_KEY: 'ab'.repeat(32),
      WINDOW_KEY: 'k'.repeat(64),
    };
    expect(loadConfig({ ...base, ...online }).ONLINE_URL).toBe('https://site.test');
    expect(() => loadConfig({ ...base, ONLINE_URL: online.ONLINE_URL })).toThrow(/go together/);
  });

  it('serves no web build unless WEB_DIR names one', () => {
    expect(loadConfig(base).WEB_DIR).toBeUndefined();
    expect(loadConfig({ ...base, WEB_DIR: '../web/dist' }).WEB_DIR).toBe('../web/dist');
  });

  it('marks the session cookie secure only in production over https', () => {
    const production = {
      ...base,
      NODE_ENV: 'production',
      TRUST_PROXY: 'false',
      SESSION_SECRET: 'x'.repeat(32),
    };
    const secure = (env: Record<string, string>) => loadConfig(env).SESSION_COOKIE_SECURE;
    expect(secure({ ...production, WEB_ORIGIN: 'https://sparring.app' })).toBe(true);
    expect(secure({ ...production, WEB_ORIGIN: 'http://127.0.0.1:51247' })).toBe(false);
    expect(secure({ ...base, WEB_ORIGIN: 'https://sparring.app' })).toBe(false);
  });
});
