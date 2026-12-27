import { z } from 'zod';
import {
  chesscomGameSchema,
  type ChesscomGame,
  type ScoutRatings,
  type TimeClass,
} from '@sparring/shared';

export const USER_AGENT = 'Sparring (+https://github.com/chrismoussounda/sparring-chess)';

export type Fetch = typeof fetch;

export class RateLimited extends Error {
  constructor(readonly retryAfterMs: number) {
    super(`Rate limited, retry in ${retryAfterMs} ms`);
  }
}

function retryAfter(response: Response, fallbackMs: number): number {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : fallbackMs;
}

async function get(fetchFn: Fetch, url: string, headers: Record<string, string> = {}) {
  const response = await fetchFn(url, { headers: { 'User-Agent': USER_AGENT, ...headers } });
  if (response.status === 429) throw new RateLimited(retryAfter(response, 60_000));
  return response;
}

export async function chesscomPlayer(
  fetchFn: Fetch,
  username: string,
): Promise<{ username: string; location: string | null } | null> {
  const response = await get(fetchFn, `https://api.chess.com/pub/player/${username}`);
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error(`chess.com answered ${response.status}`);
  const body = z
    .object({ username: z.string(), location: z.string().nullish() })
    .parse(await response.json());
  return { username: body.username.toLowerCase(), location: body.location ?? null };
}

export async function chesscomArchives(fetchFn: Fetch, username: string): Promise<string[]> {
  const response = await get(
    fetchFn,
    `https://api.chess.com/pub/player/${username}/games/archives`,
  );
  if (!response.ok) throw new Error(`chess.com answered ${response.status}`);
  return z.object({ archives: z.array(z.string()) }).parse(await response.json()).archives;
}

const ratingSchema = z.object({ last: z.object({ rating: z.number() }) }).optional();

/** The player's current rating per time class; null for an unknown player. */
export async function chesscomRatings(
  fetchFn: Fetch,
  username: string,
): Promise<ScoutRatings | null> {
  const response = await get(fetchFn, `https://api.chess.com/pub/player/${username}/stats`);
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw new Error(`chess.com answered ${response.status}`);
  const body = z
    .object({
      chess_bullet: ratingSchema,
      chess_blitz: ratingSchema,
      chess_rapid: ratingSchema,
      chess_daily: ratingSchema,
    })
    .parse(await response.json());
  const ratings: ScoutRatings = {};
  for (const timeClass of ['bullet', 'blitz', 'rapid', 'daily'] as const) {
    const rating = body[`chess_${timeClass}`]?.last.rating;
    if (rating !== undefined) ratings[timeClass] = rating;
  }
  return ratings;
}

export type ArchiveResult =
  | { changed: false }
  | { changed: true; etag: string | null; games: ChesscomGame[]; invalid: number };

export async function chesscomArchive(
  fetchFn: Fetch,
  url: string,
  etag?: string,
): Promise<ArchiveResult> {
  const response = await get(fetchFn, url, etag ? { 'If-None-Match': etag } : {});
  if (response.status === 304) return { changed: false };
  if (!response.ok) throw new Error(`chess.com answered ${response.status}`);
  const body = z.object({ games: z.array(z.unknown()) }).parse(await response.json());
  const games: ChesscomGame[] = [];
  for (const game of body.games) {
    const parsed = chesscomGameSchema.safeParse(game);
    if (parsed.success) games.push(parsed.data);
  }
  return {
    changed: true,
    etag: response.headers.get('etag'),
    games,
    invalid: body.games.length - games.length,
  };
}

const LICHESS_PERFS: Record<string, TimeClass> = {
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  classical: 'classical',
  correspondence: 'daily',
};

/** The player's Lichess name and rating per time class, leaving out perfs never played; null for an unknown or closed account. */
export async function lichessUser(
  fetchFn: Fetch,
  username: string,
): Promise<{ username: string; ratings: ScoutRatings } | null> {
  const response = await get(fetchFn, `https://lichess.org/api/user/${username}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Lichess answered ${response.status}`);
  const body = z
    .object({
      username: z.string(),
      disabled: z.boolean().optional(),
      perfs: z
        .record(z.string(), z.object({ rating: z.number(), games: z.number() }).partial())
        .optional(),
    })
    .parse(await response.json());
  if (body.disabled) return null;
  const ratings: ScoutRatings = {};
  for (const [perf, timeClass] of Object.entries(LICHESS_PERFS)) {
    const { rating, games } = body.perfs?.[perf] ?? {};
    if (rating !== undefined && games) ratings[timeClass] = rating;
  }
  return { username: body.username, ratings };
}

export interface LichessGamesOptions {
  /** Both compare with the time a game started, not when it ended. */
  since?: number;
  until?: number;
  perfType?: 'correspondence';
  max?: number;
  /** Adds the server analysis (evaluations and accuracy) of games that have one. */
  analysis?: boolean;
}

export function lichessGamesUrl(username: string, options: LichessGamesOptions) {
  const params = new URLSearchParams({ pgnInJson: 'true', clocks: 'true', opening: 'true' });
  if (options.since !== undefined) params.set('since', String(options.since));
  if (options.until !== undefined) params.set('until', String(options.until));
  if (options.perfType) params.set('perfType', options.perfType);
  if (options.max !== undefined) params.set('max', String(options.max));
  if (options.analysis) {
    params.set('evals', 'true');
    params.set('accuracy', 'true');
  }
  return `https://lichess.org/api/games/user/${username}?${params}`;
}

/** Streams the NDJSON export line by line, so a long history never sits in memory at once. */
export async function* lichessGames(
  fetchFn: Fetch,
  username: string,
  options: LichessGamesOptions = {},
): AsyncGenerator<unknown> {
  const response = await get(fetchFn, lichessGamesUrl(username, options), {
    Accept: 'application/x-ndjson',
  });
  if (response.status === 404) return;
  if (!response.ok || !response.body) throw new Error(`Lichess answered ${response.status}`);
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) yield JSON.parse(line);
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer);
}
