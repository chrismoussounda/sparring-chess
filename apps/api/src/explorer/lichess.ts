import type { KeyValueStore } from '@sparring/coach';
import {
  DEFAULT_SPEEDS,
  positionKey,
  ratingBucket,
  type ExplorerPosition,
  type ExplorerSpeed,
} from '@sparring/shared';
import { z } from 'zod';

const BACK_OFF_MS = 60_000;
const TIMEOUT_MS = 10_000;
const MOVES = 20;
// Past this, a caller would wait minutes behind a 429; better to say the explorer is busy.
const MAX_WAITING = 30;
const TTL_SECONDS = { lichess: 7 * 86_400, masters: 30 * 86_400 };

const openingSchema = z.object({ eco: z.string(), name: z.string() }).nullish();
const positionSchema = z.object({
  white: z.number(),
  draws: z.number(),
  black: z.number(),
  opening: openingSchema,
  moves: z.array(
    z.object({
      uci: z.string(),
      san: z.string(),
      white: z.number(),
      draws: z.number(),
      black: z.number(),
      averageRating: z.number().nullish(),
      opening: openingSchema,
    }),
  ),
});

export type ExplorerRequest =
  | { db: 'lichess'; fen: string; rating?: number; speeds?: readonly ExplorerSpeed[] }
  | { db: 'masters'; fen: string };

/** Background scans ask with `low` priority so that a live game's lookup never waits behind them. */
export type ExplorerPriority = 'high' | 'low';

interface QueuedLookup {
  key: string;
  priority: ExplorerPriority;
  run: () => void;
}

export class ExplorerError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface LichessExplorerDeps {
  token: string;
  cache: KeyValueStore;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Lichess writes castling as the king taking its rook; the rest of the app uses e1g1. */
const CASTLING: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

/**
 * Lichess asks API clients for one request at a time and a full minute of silence after a 429,
 * so every lookup goes through one queue, and answers are cached since they barely move.
 * Live lookups go ahead of background scans in that queue.
 */
export class LichessExplorer {
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly queued: QueuedLookup[] = [];
  private busy = false;
  private waiting = 0;
  private pausedUntil = 0;
  private readonly pending = new Map<string, Promise<ExplorerPosition>>();

  constructor(private readonly deps: LichessExplorerDeps) {
    this.baseUrl = deps.baseUrl ?? 'https://explorer.lichess.org';
    this.fetch = deps.fetch ?? fetch;
    this.now = deps.now ?? Date.now;
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async position(
    request: ExplorerRequest,
    { priority = 'high' }: { priority?: ExplorerPriority } = {},
  ): Promise<ExplorerPosition> {
    const url = this.url(request);
    const key = `explorer:v2:${url.search}`;
    const cached = await this.deps.cache.get(key);
    if (cached) return JSON.parse(cached) as ExplorerPosition;

    const running = this.pending.get(key);
    if (running) {
      if (priority === 'high') this.promote(key);
      return running;
    }
    const lookup = this.enqueue(key, priority, () => this.fetchPosition(url)).then(
      async (position) => {
        await this.deps.cache.set(key, JSON.stringify(position), 'EX', TTL_SECONDS[request.db]);
        return position;
      },
    );
    this.pending.set(key, lookup);
    try {
      return await lookup;
    } finally {
      this.pending.delete(key);
    }
  }

  private url(request: ExplorerRequest): URL {
    const url = new URL(`/${request.db}`, this.baseUrl);
    // Move counters do not change the answer; dropping them lets transpositions share a cache entry.
    url.searchParams.set('fen', `${positionKey(request.fen)} 0 1`);
    url.searchParams.set('moves', String(MOVES));
    url.searchParams.set('topGames', '0');
    if (request.db === 'lichess') {
      url.searchParams.set('variant', 'standard');
      url.searchParams.set('recentGames', '0');
      url.searchParams.set('speeds', [...(request.speeds ?? DEFAULT_SPEEDS)].sort().join(','));
      if (request.rating !== undefined) {
        url.searchParams.set('ratings', String(ratingBucket(request.rating)));
      }
    }
    return url;
  }

  private enqueue<T>(key: string, priority: ExplorerPriority, run: () => Promise<T>): Promise<T> {
    if (this.waiting >= MAX_WAITING) {
      return Promise.reject(new ExplorerError('the Lichess explorer is busy', 503));
    }
    this.waiting += 1;
    return new Promise<T>((resolve, reject) => {
      const lookup: QueuedLookup = {
        key,
        priority,
        run: () => {
          run()
            .then(resolve, reject)
            .finally(() => {
              this.waiting -= 1;
              this.busy = false;
              this.next();
            });
        },
      };
      this.insert(lookup);
      this.next();
    });
  }

  private insert(lookup: QueuedLookup) {
    const firstLow = this.queued.findIndex((q) => q.priority === 'low');
    if (lookup.priority === 'low' || firstLow < 0) this.queued.push(lookup);
    else this.queued.splice(firstLow, 0, lookup);
  }

  /** A live lookup that finds a scan already asking for the same position moves it up. */
  private promote(key: string) {
    const index = this.queued.findIndex((q) => q.key === key && q.priority === 'low');
    if (index < 0) return;
    const [lookup] = this.queued.splice(index, 1);
    this.insert({ ...lookup!, priority: 'high' });
  }

  private next() {
    if (this.busy) return;
    const lookup = this.queued.shift();
    if (!lookup) return;
    this.busy = true;
    lookup.run();
  }

  private async fetchPosition(url: URL, retried = false): Promise<ExplorerPosition> {
    const wait = this.pausedUntil - this.now();
    if (wait > 0) await this.sleep(wait);

    const response = await this.fetch(url, {
      headers: { authorization: `Bearer ${this.deps.token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((err: unknown) => {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      throw new ExplorerError(
        timedOut ? 'the Lichess explorer is too slow' : 'the Lichess explorer cannot be reached',
        timedOut ? 503 : 502,
      );
    });
    if (response.status === 429) {
      this.pausedUntil = this.now() + BACK_OFF_MS;
      if (retried) throw new ExplorerError('the Lichess explorer is rate limiting us', 503);
      return this.fetchPosition(url, true);
    }
    if (!response.ok) {
      throw new ExplorerError(`the Lichess explorer answered ${response.status}`, 502);
    }
    const parsed = positionSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ExplorerError('unexpected Lichess explorer answer', 502);
    const { white, draws, black, opening, moves } = parsed.data;
    return {
      white,
      draws,
      black,
      opening: opening ?? null,
      moves: moves.map((move) => ({
        uci: move.san.startsWith('O-O') ? (CASTLING[move.uci] ?? move.uci) : move.uci,
        san: move.san,
        white: move.white,
        draws: move.draws,
        black: move.black,
        averageRating: move.averageRating ?? null,
        opening: move.opening ?? null,
      })),
    };
  }
}
