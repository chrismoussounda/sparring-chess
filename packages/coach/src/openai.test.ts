import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { openaiCompatibleModel } from './openai.js';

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
