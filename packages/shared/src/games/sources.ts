import { z } from 'zod';
import {
  colorOf,
  ratingOf,
  pgnResult,
  timeClassOf,
  utcDate,
  type GameRecord,
  type TimeClass,
} from './record.js';
import { parsePgn } from './pgn.js';
import { openingOf } from './openings.js';

const chesscomSide = z.object({
  username: z.string(),
  rating: z.number().optional(),
  result: z.string(),
});

export const chesscomGameSchema = z.object({
  url: z.string(),
  pgn: z.string().optional(),
  time_control: z.string().optional(),
  time_class: z.string().optional(),
  end_time: z.number(),
  rules: z.string(),
  white: chesscomSide,
  black: chesscomSide,
  eco: z.string().optional(),
  /** Only on games someone reviewed on chess.com. */
  accuracies: z.object({ white: z.number(), black: z.number() }).optional(),
});
export type ChesscomGame = z.infer<typeof chesscomGameSchema>;

const lichessSide = z.object({
  user: z.object({ name: z.string() }).optional(),
  rating: z.number().optional(),
  analysis: z.object({ accuracy: z.number().optional() }).optional(),
});

export const lichessGameSchema = z.object({
  id: z.string(),
  variant: z.string(),
  speed: z.string().optional(),
  createdAt: z.number().optional(),
  lastMoveAt: z.number(),
  pgn: z.string().optional(),
  players: z.object({ white: lichessSide, black: lichessSide }),
  /** White's evaluation after each move, on games Lichess analysed and exported with `evals`. */
  analysis: z
    .array(z.object({ eval: z.number().optional(), mate: z.number().optional() }))
    .optional(),
  opening: z.object({ eco: z.string(), name: z.string() }).optional(),
});
export type LichessGame = z.infer<typeof lichessGameSchema>;

const TIME_CLASS_NAMES: Record<string, TimeClass> = {
  ultraBullet: 'bullet',
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  classical: 'classical',
  correspondence: 'daily',
  daily: 'daily',
};

/** Named from the moves, as Lichess does: chess.com only gives a URL slug without punctuation. */
export function namedOpening(startFen: string, moves: readonly string[], eco?: string) {
  const opening = openingOf(startFen, moves);
  return { openingEco: opening?.eco ?? eco ?? null, openingName: opening?.name ?? null };
}

export function fromChesscom(game: ChesscomGame, username: string): GameRecord | null {
  if (game.rules !== 'chess' || !game.pgn) return null;
  const parsed = parsePgn(game.pgn);
  const myColor = colorOf(game.white.username, game.black.username, username);
  const result = pgnResult(parsed?.headers.Result);
  if (!parsed || !myColor || !result) return null;
  const timeControl = game.time_control ?? parsed.headers.TimeControl ?? null;
  return {
    source: 'chesscom',
    externalId: game.url,
    pgn: game.pgn,
    white: game.white.username,
    black: game.black.username,
    whiteRating: ratingOf(game.white.rating),
    blackRating: ratingOf(game.black.rating),
    result,
    timeControl,
    timeClass: TIME_CLASS_NAMES[game.time_class ?? ''] ?? timeClassOf(timeControl),
    playedAt: new Date(game.end_time * 1000),
    ...namedOpening(parsed.startFen, parsed.moves, parsed.headers.ECO),
    myColor,
    startFen: parsed.startFen,
    moves: parsed.moves,
    clocksMs: parsed.clocksMs,
  };
}

export function fromLichess(game: LichessGame, username: string): GameRecord | null {
  if (game.variant !== 'standard' || !game.pgn) return null;
  const parsed = parsePgn(game.pgn);
  const white = game.players.white.user?.name ?? 'Anonymous';
  const black = game.players.black.user?.name ?? 'Anonymous';
  const myColor = colorOf(white, black, username);
  const result = pgnResult(parsed?.headers.Result);
  if (!parsed || !myColor || !result) return null;
  const timeControl = parsed.headers.TimeControl ?? null;
  return {
    source: 'lichess',
    externalId: game.id,
    pgn: game.pgn,
    white,
    black,
    whiteRating: ratingOf(game.players.white.rating),
    blackRating: ratingOf(game.players.black.rating),
    result,
    timeControl,
    timeClass: TIME_CLASS_NAMES[game.speed ?? ''] ?? timeClassOf(timeControl),
    playedAt: new Date(game.lastMoveAt),
    ...(game.opening
      ? { openingEco: game.opening.eco, openingName: game.opening.name }
      : namedOpening(parsed.startFen, parsed.moves)),
    myColor,
    startFen: parsed.startFen,
    moves: parsed.moves,
    clocksMs: parsed.clocksMs,
  };
}

/** An uploaded game: the player is found by name, or given when the names don't match. */
export function fromPgn(
  pgn: string,
  options: { externalId: string; username: string; color?: 'white' | 'black' },
): GameRecord | null {
  const parsed = parsePgn(pgn);
  if (!parsed) return null;
  const { headers } = parsed;
  const white = headers.White && headers.White !== '?' ? headers.White : 'White';
  const black = headers.Black && headers.Black !== '?' ? headers.Black : 'Black';
  const myColor = options.color ?? colorOf(white, black, options.username);
  const result = pgnResult(headers.Result);
  if (!myColor || !result) return null;
  const timeControl = headers.TimeControl ?? null;
  return {
    source: 'pgn',
    externalId: options.externalId,
    pgn,
    white,
    black,
    whiteRating: ratingOf(headers.WhiteElo),
    blackRating: ratingOf(headers.BlackElo),
    result,
    timeControl,
    timeClass: timeClassOf(timeControl),
    playedAt: utcDate(headers.UTCDate ?? headers.Date, headers.UTCTime) ?? new Date(),
    ...(headers.Opening
      ? { openingEco: headers.ECO ?? null, openingName: headers.Opening }
      : namedOpening(parsed.startFen, parsed.moves, headers.ECO)),
    myColor,
    startFen: parsed.startFen,
    moves: parsed.moves,
    clocksMs: parsed.clocksMs,
  };
}
