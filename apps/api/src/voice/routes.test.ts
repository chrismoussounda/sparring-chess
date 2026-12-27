import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MemoryStore } from '@sparring/coach';
import { afterEach, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../auth/sessions.js';
import { setup, signUp } from '../auth/testing.js';
import { VoiceBudget } from './budget.js';
import { googleSpeech } from './google.js';
import { voiceRoutes } from './routes.js';

const REQUEST = { text: 'Le cavalier attaque.', lang: 'fr', voice: 'Kore' };
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

type Answer = { status: number; body: string } | 'cut';

async function googleServer() {
  const calls: { url?: string; headers: IncomingHttpHeaders; body: unknown }[] = [];
  const state: { answer: Answer } = {
    answer: {
      status: 200,
      body: JSON.stringify({ audioContent: Buffer.from('mp3').toString('base64') }),
    },
  };
  const server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => {
      calls.push({ url: request.url, headers: request.headers, body: JSON.parse(raw) });
      if (state.answer === 'cut') return void request.socket.destroy();
      response.writeHead(state.answer.status).end(state.answer.body);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  closers.push(() => server.close());
  return { calls, state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function voiceApp(charactersPerAccount = 1000) {
  const google = await googleServer();
  const { app } = await setup();
  await app.register(voiceRoutes, {
    synthesize: googleSpeech({ apiKey: 'test-key', url: google.url, fetch }),
    budget: new VoiceBudget(new MemoryStore(), { charactersPerMonth: 1000, charactersPerAccount }),
  });
  const { cookie } = await signUp(app);
  const say = (payload: object = REQUEST, signedIn = true) =>
    app.inject({
      method: 'POST',
      url: '/voice/speech',
      payload,
      ...(signedIn && { cookies: { [SESSION_COOKIE]: cookie } }),
    });
  return { say, google };
}

describe('voice routes', () => {
  it('answers the audio Google made of the text', async () => {
    const { say, google } = await voiceApp();
    const response = await say();
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('audio/mpeg');
    expect(response.rawPayload.toString()).toBe('mp3');
    expect(google.calls).toHaveLength(1);
    expect(google.calls[0]).toMatchObject({
      url: '/v1/text:synthesize',
      headers: { 'x-goog-api-key': 'test-key' },
      body: {
        input: { text: 'Le cavalier attaque.' },
        voice: { languageCode: 'fr-FR', name: 'fr-FR-Chirp3-HD-Kore' },
        audioConfig: { audioEncoding: 'MP3' },
      },
    });
  });

  it('needs an account and a valid request', async () => {
    const { say, google } = await voiceApp();
    expect((await say(REQUEST, false)).statusCode).toBe(401);
    expect((await say({ ...REQUEST, voice: 'Studio-A' })).statusCode).toBe(400);
    expect((await say({ ...REQUEST, text: ' ' })).statusCode).toBe(400);
    expect((await say({ ...REQUEST, text: 'x'.repeat(1001) })).statusCode).toBe(400);
    expect(google.calls).toHaveLength(0);
  });

  it('says a known sentence again without counting it', async () => {
    const { say, google } = await voiceApp(REQUEST.text.length);
    expect((await say()).statusCode).toBe(200);
    expect((await say()).statusCode).toBe(200);
    expect(google.calls).toHaveLength(1);
    const limited = await say({ ...REQUEST, text: 'Autre.' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: 'account-limit' });
    expect(google.calls).toHaveLength(1);
  });

  it('gives the characters back only when Google refused', async () => {
    const { say, google } = await voiceApp(REQUEST.text.length);
    const good = google.state.answer;
    google.state.answer = { status: 403, body: 'no' };
    expect((await say()).statusCode).toBe(502);
    google.state.answer = 'cut';
    expect((await say()).statusCode).toBe(502);
    google.state.answer = good;
    expect((await say()).statusCode).toBe(429);
  });
});
