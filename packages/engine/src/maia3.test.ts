import { describe, expect, it, vi } from 'vitest';
import {
  expectedScore,
  Maia3Client,
  Maia3Error,
  sampleHumanMove,
  type Maia3Position,
} from './maia3.js';

const policy = { moves: { e2e4: 0.6, d2d4: 0.4 }, wdl: [400, 300, 300], after: {} };

function fakeFetch(handler: (body: { positions: unknown[] }) => Response | Promise<Response>) {
  return vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    handler(JSON.parse(String(init?.body ?? '{}'))),
  );
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const start: Maia3Position = { eloSelf: 1500, eloOppo: 1400 };

describe('Maia3Client', () => {
  it('sends positions in the service format', async () => {
    const fetch = fakeFetch(() => json({ model: 'maia3-5m', positions: [policy] }));
    const client = new Maia3Client({ url: 'http://maia:8000/', fetch });

    const [result] = await client.policy([
      { fen: 'fen', moves: ['e2e4'], eloSelf: 1499.6, eloOppo: 1400, wdlFor: ['e7e5'] },
    ]);

    expect(result).toEqual(policy);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://maia:8000/policy');
    expect(JSON.parse(String(init?.body))).toEqual({
      positions: [
        { fen: 'fen', moves: ['e2e4'], elo_self: 1500, elo_oppo: 1400, wdl_for: ['e7e5'] },
      ],
    });
  });

  it('leaves the start position to the service', async () => {
    const fetch = fakeFetch(() => json({ model: 'maia3-5m', positions: [policy] }));
    await new Maia3Client({ url: 'http://maia', fetch }).policy([start]);
    expect(JSON.parse(String(fetch.mock.calls[0]![1]?.body)).positions[0]).not.toHaveProperty(
      'fen',
    );
  });

  it('splits large batches and keeps the order', async () => {
    const fetch = fakeFetch(({ positions }) =>
      json({
        model: 'maia3-5m',
        positions: positions.map((p) => ({
          ...policy,
          wdl: [(p as { elo_self: number }).elo_self, 0, 0],
        })),
      }),
    );
    const positions = Array.from({ length: 130 }, (_, i) => ({ eloSelf: i, eloOppo: 1500 }));

    const results = await new Maia3Client({ url: 'http://maia', fetch }).policy(positions);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(results.map((r) => r.wdl[0])).toEqual(positions.map((p) => p.eloSelf));
  });

  it('sends one chunk at a time', async () => {
    let inFlight = 0;
    let most = 0;
    const fetch = fakeFetch(async ({ positions }) => {
      most = Math.max(most, ++inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      return json({ model: 'maia3-5m', positions: positions.map(() => policy) });
    });
    const positions = Array.from({ length: 130 }, () => start);

    await new Maia3Client({ url: 'http://maia', fetch }).policy(positions);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
  });

  it('reports the service error', async () => {
    const fetch = fakeFetch(() => json({ detail: 'position 0: illegal move e2e5' }, 422));
    const error = await new Maia3Client({ url: 'http://maia', fetch })
      .policy([start])
      .catch((e) => e);
    expect(error).toBeInstanceOf(Maia3Error);
    expect(error.status).toBe(422);
    expect(error.message).toContain('illegal move e2e5');
  });

  it('rejects a response that does not match the request', async () => {
    const fetch = fakeFetch(() => json({ model: 'maia3-5m', positions: [] }));
    await expect(new Maia3Client({ url: 'http://maia', fetch }).policy([start])).rejects.toThrow(
      'unexpected response',
    );
  });

  it('reports an unreachable service', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(new Maia3Client({ url: 'http://maia', fetch }).health()).rejects.toThrow(
      'Maia-3 is unreachable: fetch failed',
    );
  });

  it('samples human moves by probability, leaving out the rare ones', () => {
    const moves = { e2e4: 0.5, d2d4: 0.495, g2g4: 0.005 };
    expect(sampleHumanMove(moves, () => 0)).toBe('e2e4');
    expect(sampleHumanMove(moves, () => 0.6)).toBe('d2d4');
    expect(sampleHumanMove(moves, () => 0.9999)).toBe('d2d4');
    expect(sampleHumanMove({ a2a3: 0.004, h2h3: 0.006 }, () => 0.9)).toBe('h2h3');
    expect(sampleHumanMove({}, () => 0.5)).toBeNull();
  });

  it('turns a WDL into an expected score', () => {
    expect(expectedScore([500, 200, 300])).toBe(0.6);
  });
});

const url = process.env.MAIA3_URL;

describe.skipIf(!url)('Maia-3 service', () => {
  it('gives a human move distribution at each rating', async () => {
    const client = new Maia3Client({ url: url! });
    const italian = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
    const [weak, strong] = await client.policy([
      { moves: italian, eloSelf: 700, eloOppo: 700, wdlFor: ['f3g5'] },
      { moves: italian, eloSelf: 2200, eloOppo: 2200 },
    ]);
    expect(Object.keys(weak!.moves)).toContain('e1g1');
    expect(Object.values(weak!.moves).reduce((a, b) => a + b)).toBeCloseTo(1, 2);
    expect(weak!.moves).not.toEqual(strong!.moves);
    expect(Object.keys(weak!.after)).toEqual(['f3g5']);
  });
});
