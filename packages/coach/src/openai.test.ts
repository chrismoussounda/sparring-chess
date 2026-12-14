import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { checkOpenAICompatibleKey, openaiCompatibleModel } from './openai.js';
import { PrivateAddressError } from './publicFetch.js';

interface Received {
  url: string;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

let server: Server | undefined;

afterEach(
  () => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())),
);

async function readBody(req: IncomingMessage) {
  let raw = '';
  for await (const chunk of req) raw += String(chunk);
  return JSON.parse(raw) as Record<string, unknown>;
}

async function fakeServer(chunks: object[]) {
  const received: Received[] = [];
  server = createServer(async (req, res) => {
    received.push({
      url: req.url ?? '',
      authorization: req.headers.authorization,
      body: await readBody(req),
    });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    res.end('data: [DONE]\n\n');
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { baseURL: `http://127.0.0.1:${port}/v1`, received };
}

const delta = (content: object, finish_reason: string | null = null) => ({
  id: 'c1',
  object: 'chat.completion.chunk',
  created: 0,
  model: 'm',
  choices: [{ index: 0, delta: content, finish_reason }],
});

const request = {
  model: 'llama3.2',
  system: 'You are a chess coach.',
  prompt: 'Explain Nc7+.',
  effort: 'low' as const,
};

describe('openaiCompatibleModel', () => {
  it('streams the answer and reports the server usage', async () => {
    const { baseURL, received } = await fakeServer([
      delta({ role: 'assistant', content: 'Nc7+ forks ' }),
      delta({ content: 'the king and rook. ' }, 'stop'),
      { ...delta({}), choices: [], usage: { prompt_tokens: 120, completion_tokens: 9 } },
    ]);
    const deltas: string[] = [];
    const reply = await openaiCompatibleModel({ baseURL, apiKey: 'key-1' }).complete(request, (d) =>
      deltas.push(d),
    );
    expect(reply).toEqual({
      text: 'Nc7+ forks the king and rook.',
      inputTokens: 120,
      outputTokens: 9,
      refused: false,
    });
    expect(deltas).toEqual(['Nc7+ forks ', 'the king and rook. ']);
    expect(received[0]!.url).toBe('/v1/chat/completions');
    expect(received[0]!.authorization).toBe('Bearer key-1');
    expect(received[0]!.body).toMatchObject({
      model: 'llama3.2',
      stream: true,
      messages: [
        { role: 'system', content: 'You are a chess coach.' },
        { role: 'user', content: 'Explain Nc7+.' },
      ],
    });
  });

  it('asks for a JSON schema when the coach needs one', async () => {
    const { baseURL, received } = await fakeServer([delta({ content: '{}' }, 'stop')]);
    const schema = { type: 'object', additionalProperties: false, properties: {} };
    await openaiCompatibleModel({ baseURL }).complete({ ...request, format: schema });
    expect(received[0]!.body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'answer', schema, strict: true },
    });
  });

  it('estimates tokens when the server sends no usage', async () => {
    const { baseURL } = await fakeServer([delta({ content: 'Develop a piece.' }, 'stop')]);
    const reply = await openaiCompatibleModel({ baseURL }).complete(request);
    expect(reply.inputTokens).toBe(Math.ceil((request.system + request.prompt).length / 4));
    expect(reply.outputTokens).toBe(4);
  });

  it('reports refusals and filtered answers', async () => {
    const refusal = await fakeServer([delta({ refusal: 'I cannot help.' }, 'stop')]);
    expect((await openaiCompatibleModel(refusal).complete(request)).refused).toBe(true);
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    const filtered = await fakeServer([delta({ content: 'Fine' }, 'content_filter')]);
    expect((await openaiCompatibleModel(filtered).complete(request)).refused).toBe(true);
  });
});

describe('checkOpenAICompatibleKey', () => {
  async function answering(status: number, keyMessage = false) {
    const received: Received[] = [];
    server = createServer(async (req, res) => {
      received.push({
        url: req.url ?? '',
        authorization: req.headers.authorization,
        body: await readBody(req),
      });
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify(
          status === 200
            ? { id: 'c1', object: 'chat.completion', created: 0, model: 'm', choices: [] }
            : { error: { message: status === 400 && keyMessage ? 'API key not valid.' : 'no' } },
        ),
      );
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { baseURL: `http://127.0.0.1:${port}/v1`, received };
  }
  const close = () => new Promise<void>((resolve) => server!.close(() => resolve()));

  it('asks the model for a short answer with the key', async () => {
    const { baseURL, received } = await answering(200);
    expect(await checkOpenAICompatibleKey({ baseURL, apiKey: 'k1', model: 'gpt-x' })).toBe('ok');
    expect(received[0]).toMatchObject({
      url: '/v1/chat/completions',
      authorization: 'Bearer k1',
      body: { model: 'gpt-x' },
    });
  });

  it('tells a refused key, an unknown model and an unreachable server apart', async () => {
    for (const [status, result] of [
      [401, 'refused'],
      [403, 'refused'],
      [402, 'no-credit'],
      [404, 'unknown-model'],
      [400, 'unknown-model'],
      [500, 'unreachable'],
    ] as const) {
      const { baseURL } = await answering(status);
      expect(await checkOpenAICompatibleKey({ baseURL, apiKey: 'k', model: 'm' })).toBe(result);
      await close();
    }
    const wrongKey = await answering(400, true);
    expect(await checkOpenAICompatibleKey({ ...wrongKey, apiKey: 'k', model: 'm' })).toBe(
      'refused',
    );
    await close();
    server = undefined;
    const offline: typeof globalThis.fetch = () => Promise.reject(new TypeError('offline'));
    const baseURL = 'https://example.invalid/v1';
    expect(await checkOpenAICompatibleKey({ baseURL, model: 'm', fetch: offline })).toBe(
      'unreachable',
    );
    const guarded: typeof globalThis.fetch = () => Promise.reject(new PrivateAddressError('x'));
    expect(await checkOpenAICompatibleKey({ baseURL, model: 'm', fetch: guarded })).toBe(
      'private-address',
    );
  });
});
