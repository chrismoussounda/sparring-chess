import { describe, expect, it } from 'vitest';
import { CoachProxyError, proxyModel } from './proxy.js';

const MODELS = { fast: 'haiku', deep: 'sonnet' };

function streamed(chunks: string[], status = 200) {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });
    return new Response(body, { status });
  }) as typeof globalThis.fetch;
  return { fetch, sent };
}

const REPLY = { text: 'Nf3 holds.', inputTokens: 10, outputTokens: 4, refused: false };

describe('proxyModel', () => {
  it('sends the tier and streams the text, across chunk boundaries', async () => {
    const { fetch, sent } = streamed([
      '{"delta":"Nf3 "}\n{"del',
      `ta":"holds."}\n{"reply":${JSON.stringify(REPLY)}}`,
    ]);
    const model = proxyModel({
      url: 'https://server.test/api/coach/proxy',
      models: MODELS,
      headers: async () => ({ cookie: 'sid=abc' }),
      fetch,
    });
    const deltas: string[] = [];
    const reply = await model.complete(
      { model: 'sonnet', system: 's', prompt: 'p', effort: 'medium' },
      (d) => deltas.push(d),
    );
    expect(reply).toEqual(REPLY);
    expect(deltas).toEqual(['Nf3 ', 'holds.']);
    expect(sent[0]!.url).toBe('https://server.test/api/coach/proxy');
    expect(sent[0]!.init.headers).toMatchObject({ cookie: 'sid=abc' });
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({
      tier: 'deep',
      system: 's',
      prompt: 'p',
      effort: 'medium',
    });
  });

  it('fails on a refused call, an error line or a missing reply', async () => {
    const request = { model: 'haiku', system: 's', prompt: 'p', effort: 'low' as const };
    const call = (chunks: string[], status?: number) =>
      proxyModel({
        url: 'u',
        models: MODELS,
        headers: () => ({}),
        ...streamed(chunks, status),
      }).complete(request);
    await expect(call(['{"error":"limit"}'], 429)).rejects.toMatchObject({ status: 429 });
    await expect(call(['{"delta":"a"}\n{"error":"model failed"}\n'])).rejects.toThrow(
      'model failed',
    );
    await expect(call(['{"delta":"a"}\n'])).rejects.toBeInstanceOf(CoachProxyError);
  });
});
