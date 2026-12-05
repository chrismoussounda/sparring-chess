import { describe, expect, it } from 'vitest';
import { checkAnthropicKey } from './client.js';

const answering = (status: number) => {
  const urls: string[] = [];
  const keys: (string | null)[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    urls.push(String(input instanceof Request ? input.url : input));
    keys.push(new Headers(init?.headers).get('authorization'));
    return new Response(
      JSON.stringify(
        status === 200
          ? { id: 'claude-haiku-5-5', type: 'model' }
          : { type: 'error', error: { type: 'error', message: 'no' } },
      ),
      { status, headers: { 'content-type': 'application/json' } },
    );
  };
  return { fetch, urls, keys };
};

describe('checkAnthropicKey', () => {
  it('asks for the model with the key', async () => {
    const { fetch, urls, keys } = answering(200);
    expect(await checkAnthropicKey('sk-ant-good', 'claude-haiku-5-5', fetch)).toBe('ok');
    expect(urls[0]).toMatch(/\/v1\/models\/claude-haiku-5-5$/);
    expect(keys[0]).toBe('Bearer sk-ant-good');
  });

  it('tells a refused key from an unreachable service', async () => {
    expect(await checkAnthropicKey('k', 'm', answering(401).fetch)).toBe('refused');
    expect(await checkAnthropicKey('k', 'm', answering(403).fetch)).toBe('refused');
    expect(await checkAnthropicKey('k', 'm', answering(529).fetch)).toBe('unreachable');
    const failing: typeof globalThis.fetch = () => Promise.reject(new TypeError('offline'));
    expect(await checkAnthropicKey('k', 'm', failing)).toBe('unreachable');
  });
});
