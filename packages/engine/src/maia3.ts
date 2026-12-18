import { z } from 'zod';

/** Win, draw and loss in permille for the side that moves. */
export type Wdl = [win: number, draw: number, loss: number];

export interface Maia3Position {
  /** Defaults to the start position. */
  fen?: string;
  /** Moves played from `fen` (UCI): Maia-3 reads the last 8 positions, so the history matters. */
  moves?: string[];
  /** Rating of the side to move, on the Lichess scale. */
  eloSelf: number;
  eloOppo: number;
  /** Moves to score with the WDL of the position they lead to. */
  wdlFor?: string[];
}

export interface Maia3Policy {
  /** Probability that a human at the rating plays each legal move, by UCI, most likely first. */
  moves: Record<string, number>;
  wdl: Wdl;
  after: Record<string, Wdl>;
}

/** The service over HTTP (`Maia3Client`) or the same model in process (`OnnxMaia3` in `@sparring/engine/onnx`). */
export interface Maia3Source {
  health(): Promise<{ model: string }>;
  policy(positions: Maia3Position[]): Promise<Maia3Policy[]>;
}

export interface Maia3ClientOptions {
  url: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class Maia3Error extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'Maia3Error';
  }
}

export const MAIA3_MAX_BATCH = 64;

const wdl = z.tuple([z.number(), z.number(), z.number()]);
const response = z.object({
  model: z.string(),
  positions: z.array(
    z.object({ moves: z.record(z.string(), z.number()), wdl, after: z.record(z.string(), wdl) }),
  ),
});

/**
 * Samples a move the way a human at the rating would choose it. Moves under `floor` are left out:
 * Maia spreads a little weight over moves almost nobody plays.
 */
export function sampleHumanMove(
  moves: Record<string, number>,
  random: () => number = Math.random,
  floor = 0.01,
): string | null {
  const entries = Object.entries(moves);
  const kept = entries.filter(([, p]) => p >= floor);
  const pool = kept.length > 0 ? kept : entries;
  const total = pool.reduce((sum, [, p]) => sum + p, 0);
  let roll = random() * total;
  for (const [move, p] of pool) {
    roll -= p;
    if (roll <= 0) return move;
  }
  return pool.at(-1)?.[0] ?? null;
}

export function expectedScore([win, draw]: Wdl): number {
  return (win + draw / 2) / 1000;
}

export class Maia3Client implements Maia3Source {
  private readonly url: string;
  private readonly timeoutMs: number;
  private readonly fetch: typeof fetch;

  constructor({
    url,
    timeoutMs = 10_000,
    fetch: fetchImpl = globalThis.fetch,
  }: Maia3ClientOptions) {
    this.url = url.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.fetch = fetchImpl;
  }

  async health(): Promise<{ model: string }> {
    const body = await this.request('/health');
    return z.object({ model: z.string() }).parse(body);
  }

  async policy(positions: Maia3Position[]): Promise<Maia3Policy[]> {
    const chunks: Maia3Position[][] = [];
    for (let i = 0; i < positions.length; i += MAIA3_MAX_BATCH) {
      chunks.push(positions.slice(i, i + MAIA3_MAX_BATCH));
    }
    // The service runs one batch at a time: parallel chunks only queue there, each eating into its own timeout.
    const results: Maia3Policy[] = [];
    for (const chunk of chunks) results.push(...(await this.batch(chunk)));
    return results;
  }

  private async batch(positions: Maia3Position[]): Promise<Maia3Policy[]> {
    const body = await this.request('/policy', {
      positions: positions.map((p) => ({
        ...(p.fen && { fen: p.fen }),
        moves: p.moves ?? [],
        elo_self: Math.round(p.eloSelf),
        elo_oppo: Math.round(p.eloOppo),
        wdl_for: p.wdlFor ?? [],
      })),
    });
    const parsed = response.safeParse(body);
    if (!parsed.success || parsed.data.positions.length !== positions.length) {
      throw new Maia3Error('Maia-3 sent an unexpected response');
    }
    return parsed.data.positions;
  }

  private async request(path: string, json?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetch(`${this.url}${path}`, {
        method: json === undefined ? 'GET' : 'POST',
        headers: json === undefined ? undefined : { 'content-type': 'application/json' },
        body: json === undefined ? undefined : JSON.stringify(json),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new Maia3Error(`Maia-3 is unreachable: ${(error as Error).message}`);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Maia3Error(`Maia-3 answered ${res.status}: ${detail.slice(0, 200)}`, res.status);
    }
    try {
      return await res.json();
    } catch {
      throw new Maia3Error('Maia-3 sent an unexpected response');
    }
  }
}
