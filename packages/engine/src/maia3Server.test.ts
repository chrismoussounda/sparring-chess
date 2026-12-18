import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  Maia3Client,
  Maia3Error,
  type Maia3Policy,
  type Maia3Position,
  type Maia3Source,
} from './maia3.js';
import { OnnxMaia3 } from './maia3Onnx.js';
import { createMaia3Server } from './maia3Server.js';

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
});

async function serve(source: Maia3Source): Promise<string> {
  const server = createMaia3Server(source);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function fake(policy: (positions: Maia3Position[]) => Promise<Maia3Policy[]>): Maia3Source {
  return { health: async () => ({ model: 'fake' }), policy };
}

const answer: Maia3Policy = { moves: { e2e4: 1 }, wdl: [400, 300, 300], after: {} };

describe('createMaia3Server', () => {
  it('answers health with the model', async () => {
    const url = await serve(fake(async () => []));
    const res = await fetch(`${url}/health`);
    expect(await res.json()).toEqual({ status: 'ok', model: 'fake' });
  });

  it('hands the positions to the source', async () => {
    const seen: Maia3Position[][] = [];
    const url = await serve(
      fake(async (positions) => {
        seen.push(positions);
        return positions.map(() => answer);
      }),
    );
    const client = new Maia3Client({ url });

    const result = await client.policy([
      { fen: 'fen', moves: ['e2e4'], eloSelf: 1499.6, eloOppo: 1400, wdlFor: ['e7e5'] },
      { eloSelf: 1500, eloOppo: 1500 },
    ]);

    expect(result).toEqual([answer, answer]);
    expect(seen).toEqual([
      [
        { fen: 'fen', moves: ['e2e4'], eloSelf: 1500, eloOppo: 1400, wdlFor: ['e7e5'] },
        { fen: undefined, moves: [], eloSelf: 1500, eloOppo: 1500, wdlFor: [] },
      ],
    ]);
  });

  it.each([
    ['no positions', { positions: [] }],
    ['too many positions', { positions: Array(65).fill({ elo_self: 1500, elo_oppo: 1500 }) }],
    ['a rating out of range', { positions: [{ elo_self: 5001, elo_oppo: 1500 }] }],
    ['a rating that is not whole', { positions: [{ elo_self: 1500.5, elo_oppo: 1500 }] }],
    ['no rating', { positions: [{ elo_self: 1500 }] }],
    [
      'too many moves',
      { positions: [{ moves: Array(1001).fill('e2e4'), elo_self: 1, elo_oppo: 1 }] },
    ],
    [
      'too many wdl moves',
      { positions: [{ wdl_for: Array(257).fill('e2e4'), elo_self: 1, elo_oppo: 1 }] },
    ],
  ])('refuses %s with 422', async (_, body) => {
    const url = await serve(fake(async () => [answer]));
    const res = await fetch(`${url}/policy`, { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(422);
    expect(await res.json()).toHaveProperty('detail');
  });

  it('refuses a body that is not JSON', async () => {
    const url = await serve(fake(async () => [answer]));
    const res = await fetch(`${url}/policy`, { method: 'POST', body: '{' });
    expect(res.status).toBe(422);
  });

  it('passes a bad position on as 422 with its message', async () => {
    const url = await serve(
      fake(async () => {
        throw new Maia3Error('position 0: illegal move e2e5', 422);
      }),
    );
    const error = await new Maia3Client({ url })
      .policy([{ moves: ['e2e5'], eloSelf: 1500, eloOppo: 1500 }])
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Maia3Error);
    expect((error as Maia3Error).status).toBe(422);
    expect((error as Maia3Error).message).toContain('illegal move e2e5');
  });

  it('hides other failures behind a 500', async () => {
    const url = await serve(
      fake(async () => {
        throw new Error('onnx blew up at C:/secret/path');
      }),
    );
    const res = await fetch(`${url}/policy`, {
      method: 'POST',
      body: JSON.stringify({ positions: [{ elo_self: 1500, elo_oppo: 1500 }] }),
    });
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('secret');
  });

  it('answers 405 for a wrong method and 404 elsewhere', async () => {
    const url = await serve(fake(async () => []));
    expect((await fetch(`${url}/policy`)).status).toBe(405);
    expect((await fetch(`${url}/health`, { method: 'POST' })).status).toBe(405);
    expect((await fetch(`${url}/nope`)).status).toBe(404);
  });

  it('refuses a body over 4 MB with 413', async () => {
    const url = await serve(fake(async () => [answer]));
    const res = await fetch(`${url}/policy`, { method: 'POST', body: 'x'.repeat(5 * 1024 * 1024) });
    expect(res.status).toBe(413);
  });

  it('answers 413 to an endless upload, then cuts it', async () => {
    const url = new URL(`${await serve(fake(async () => [answer]))}/policy`);
    const chunk = Buffer.alloc(64 * 1024, 'x');
    const req = request(url, { method: 'POST' }).on('error', () => {});
    const status = new Promise<number | undefined>((done) =>
      req.once('response', (res) => done(res.statusCode)),
    );
    const cut = new Promise<void>((done) => req.once('close', done));
    const pump = () => {
      while (!req.destroyed && req.write(chunk));
      if (!req.destroyed) req.once('drain', pump);
    };
    pump();

    expect(await status).toBe(413);
    await cut;
  });
});

describe('createMaia3Server over OnnxMaia3', () => {
  let maia: OnnxMaia3;
  beforeAll(async () => {
    maia = await OnnxMaia3.load();
  });
  afterAll(() => maia.close());

  it('answers over HTTP exactly as in process', async () => {
    const positions: Maia3Position[] = [
      { eloSelf: 1500, eloOppo: 1500, wdlFor: ['e2e4', 'g1h3'] },
      { moves: ['e2e4', 'e7e5', 'g1f3'], eloSelf: 1100, eloOppo: 1900 },
      { moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], eloSelf: 1500, eloOppo: 1500 },
    ];
    const client = new Maia3Client({ url: await serve(maia) });

    expect(await client.health()).toEqual({ model: 'maia3-5m' });
    expect(await client.policy(positions)).toEqual(await maia.policy(positions));
  });
});
