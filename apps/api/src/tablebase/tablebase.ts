import type { KeyValueStore } from '@sparring/coach';
import {
  invertCategory,
  LOCAL_TABLEBASE_MAX_PIECES,
  pieceCount,
  positionKey,
  TABLEBASE_CATEGORIES,
  type TablebasePosition,
} from '@sparring/shared';
import { z } from 'zod';
import { LichessError, LichessQueue, type LichessPriority } from '../lichess/queue.js';

const TTL_SECONDS = 30 * 86_400;

// Lichess says syzygy-win when rounded DTZ values leave the 50-move rule in doubt.
const categorySchema = z
  .enum([...TABLEBASE_CATEGORIES, 'syzygy-win', 'syzygy-loss'])
  .transform((category) =>
    category === 'syzygy-win' ? 'maybe-win' : category === 'syzygy-loss' ? 'maybe-loss' : category,
  );
const flags = {
  checkmate: z.boolean().default(false),
  stalemate: z.boolean().default(false),
};
const answerSchema = z.object({
  category: categorySchema,
  dtz: z.number().nullish(),
  dtm: z.number().nullish(),
  ...flags,
  moves: z.array(
    z.object({
      uci: z.string(),
      san: z.string(),
      category: categorySchema,
      dtz: z.number().nullish(),
      dtm: z.number().nullish(),
      ...flags,
    }),
  ),
});

const negate = (value: number | null | undefined) => (value == null ? null : -value);

/** Lichess gives each move's result for the side to move after it; ours is the mover's. */
export function parseLichessTablebase(json: unknown): TablebasePosition {
  const parsed = answerSchema.safeParse(json);
  if (!parsed.success) throw new LichessError('unexpected Lichess tablebase answer', 502);
  const { category, dtz, dtm, checkmate, stalemate, moves } = parsed.data;
  return {
    category,
    dtz: dtz ?? null,
    dtm: dtm ?? null,
    checkmate,
    stalemate,
    moves: moves.map((move) => ({
      uci: move.uci,
      san: move.san,
      category: invertCategory(move.category),
      dtz: negate(move.dtz),
      dtm: negate(move.dtm),
      checkmate: move.checkmate,
      stalemate: move.stalemate,
    })),
    source: 'lichess',
  };
}

export interface TablebaseDeps {
  cache: KeyValueStore;
  /** Answers from the local Syzygy files, up to 5 pieces, when Lichess cannot. */
  local?: (fen: string) => Promise<TablebasePosition | null>;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class Tablebase {
  private readonly baseUrl: string;
  private readonly queue: LichessQueue;

  constructor(private readonly deps: TablebaseDeps) {
    this.baseUrl = deps.baseUrl ?? 'https://tablebase.lichess.ovh';
    this.queue = new LichessQueue({ name: 'the Lichess tablebase', ...deps });
  }

  async probe(
    fen: string,
    { priority = 'high' }: { priority?: LichessPriority } = {},
  ): Promise<TablebasePosition> {
    // The answer ignores the move counters, so transpositions share an entry.
    const position = `${positionKey(fen)} 0 1`;
    const key = `tablebase:v1:${positionKey(fen)}`;
    const cached = await this.deps.cache.get(key);
    if (cached) return JSON.parse(cached) as TablebasePosition;

    try {
      return await this.queue.run(key, priority, async () => {
        const url = new URL('/standard', this.baseUrl);
        url.searchParams.set('fen', position);
        const answer = parseLichessTablebase(await this.queue.getJson(url));
        await this.deps.cache.set(key, JSON.stringify(answer), 'EX', TTL_SECONDS);
        return answer;
      });
    } catch (err) {
      if (!(err instanceof LichessError) || pieceCount(fen) > LOCAL_TABLEBASE_MAX_PIECES) throw err;
      const local = await this.deps.local?.(position).catch(() => null);
      if (!local) throw err;
      return local;
    }
  }
}
