import type { KeyValueStore } from '@sparring/coach';
import {
  DEFAULT_SPEEDS,
  positionKey,
  ratingBucket,
  type ExplorerPosition,
  type ExplorerSpeed,
} from '@sparring/shared';
import { z } from 'zod';
import {
  LichessError,
  LichessNotConnected,
  LichessQueue,
  type LichessPriority,
} from '../lichess/queue.js';

const MOVES = 20;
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

export interface LichessExplorerDeps {
  /** Null while no Lichess account is connected: lookups then fail as when offline. */
  token: string | (() => string | null);
  onUnauthorized?: (refused: string) => void;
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

/** Opening explorer lookups, cached since they barely move. */
export class LichessExplorer {
  private readonly baseUrl: string;
  private readonly queue: LichessQueue;

  constructor(private readonly deps: LichessExplorerDeps) {
    this.baseUrl = deps.baseUrl ?? 'https://explorer.lichess.org';
    this.queue = new LichessQueue({ name: 'the Lichess explorer', ...deps });
  }

  async position(
    request: ExplorerRequest,
    { priority = 'high' }: { priority?: LichessPriority } = {},
  ): Promise<ExplorerPosition> {
    const url = this.url(request);
    const key = `explorer:v2:${url.search}`;
    const cached = await this.deps.cache.get(key);
    if (cached) return JSON.parse(cached) as ExplorerPosition;
    const { token } = this.deps;
    if (typeof token === 'function' && !token()) {
      throw new LichessNotConnected('the Lichess explorer');
    }

    return this.queue.run(key, priority, async () => {
      const position = this.parse(await this.queue.getJson(url));
      await this.deps.cache.set(key, JSON.stringify(position), 'EX', TTL_SECONDS[request.db]);
      return position;
    });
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

  private parse(json: unknown): ExplorerPosition {
    const parsed = positionSchema.safeParse(json);
    if (!parsed.success) throw new LichessError('unexpected Lichess explorer answer', 502);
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
