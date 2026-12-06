import { Chess } from 'chess.js';
import { z } from 'zod';
import { gameStatus, hasMatingMaterial, isValidFen, parseUci, type Side } from '../chess/game.js';
import type { GameRecord } from '../games/record.js';
import { namedOpening } from '../games/sources.js';
import { gameOverSchema, gameSnapshotSchema, type GameOver } from './protocol.js';
import { MAX_RATING, MIN_RATING } from './strength.js';
import { timeClassOfControl, type TimeControl } from './time-control.js';
import { timeControlSchema } from './time-control.schema.js';

const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

/** A game played against the browser's engine while the server was out of reach. */
export const offlineGameSchema = z.object({
  id: z.uuid(),
  color: z.enum(['white', 'black']),
  rating: z.number().int().min(MIN_RATING).max(MAX_RATING),
  timeControl: timeControlSchema.nullable(),
  startFen: z.string().max(100),
  /** Leading moves played before the game began, e.g. on the server before it was cut off. */
  setupPlies: z.number().int().nonnegative(),
  moves: z.array(uci).max(1000),
  over: gameOverSchema,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
});
export type OfflineGame = z.infer<typeof offlineGameSchema>;

/** A game running in the browser, as kept on the device between reloads. */
export const localGameSaveSchema = z.object({
  game: gameSnapshotSchema,
  clocks: z.object({ white: z.number(), black: z.number() }).nullable(),
  /** Date.now() when the side to move started thinking, so a reload keeps its clock running. */
  turnStartedAt: z.number(),
  startedAt: z.iso.datetime(),
});
export type LocalGameSave = z.infer<typeof localGameSaveSchema>;

/** An offline game older than this is not taken any more: the streak days it counted are long past. */
export const OFFLINE_GAME_MAX_AGE_DAYS = 30;

export interface OfflineGameResponse {
  /** False when the game was already stored, or too short to review. */
  added: boolean;
}

export const BOT_NAME = 'Sparring';

/** Whether the moves are legal and the stated end fits the final position. */
export function offlineGameEnd(game: OfflineGame): Chess | null {
  if (!isValidFen(game.startFen) || game.setupPlies > game.moves.length) return null;
  const chess = new Chess(game.startFen);
  try {
    for (const move of game.moves) chess.move(parseUci(move));
  } catch {
    return null;
  }
  return fitsPosition(chess, game.over) ? chess : null;
}

function fitsPosition(chess: Chess, over: GameOver): boolean {
  const status = gameStatus(chess);
  if (status.kind === 'checkmate') {
    return (
      over.reason === 'checkmate' && over.result === (status.winner === 'white' ? '1-0' : '0-1')
    );
  }
  if (status.kind === 'draw') return over.reason === status.reason && over.result === '1/2-1/2';
  const mover: Side = chess.turn() === 'w' ? 'white' : 'black';
  switch (over.reason) {
    case 'resign':
      return over.result !== '1/2-1/2';
    case 'agreement':
      return over.result === '1/2-1/2';
    // The side to move is the one whose clock ran out.
    case 'timeout':
      return (
        over.result !== '1/2-1/2' &&
        winnerOf(over.result) !== mover &&
        hasMatingMaterial(chess, winnerOf(over.result))
      );
    case 'timeout-vs-insufficient':
      return over.result === '1/2-1/2' && !hasMatingMaterial(chess, other(mover));
    default:
      return false;
  }
}

const winnerOf = (result: '1-0' | '0-1'): Side => (result === '1-0' ? 'white' : 'black');
const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

export interface AppGame {
  id: string;
  color: Side;
  /** The engine's rating, the opponent's rating in the record. */
  rating: number;
  timeControl: TimeControl;
  startFen: string;
  moves: string[];
  /** Clock left after each move; written to the PGN only when every move has one. */
  clocksMs: (number | null)[];
  over: GameOver;
  startedAt: Date;
  event: string;
}

const clockTag = (ms: number) => {
  const tenths = Math.max(0, Math.round(ms / 100));
  const h = Math.floor(tenths / 36_000);
  const m = Math.floor(tenths / 600) % 60;
  const s = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `[%clk ${h}:${String(m).padStart(2, '0')}:${s}]`;
};

/** A game played in Sparring, as one of the player's own, to be analysed like an imported game. */
export function appGameRecord(game: AppGame, username: string): GameRecord {
  const tc = game.timeControl;
  const timeControl = tc ? `${tc.initialMs / 1000}+${tc.incrementMs / 1000}` : null;
  const white = game.color === 'white' ? username : BOT_NAME;
  const black = game.color === 'black' ? username : BOT_NAME;
  const withClocks =
    game.clocksMs.length === game.moves.length && game.clocksMs.every((ms) => ms !== null);
  const pgn = new Chess(game.startFen);
  game.moves.forEach((move, i) => {
    pgn.move(parseUci(move));
    if (withClocks) pgn.setComment(clockTag(game.clocksMs[i]!));
  });
  const iso = game.startedAt.toISOString();
  pgn.setHeader('Event', game.event);
  pgn.setHeader('Site', 'Sparring');
  pgn.setHeader('Date', iso.slice(0, 10).replaceAll('-', '.'));
  pgn.setHeader('UTCDate', iso.slice(0, 10).replaceAll('-', '.'));
  pgn.setHeader('UTCTime', iso.slice(11, 19));
  pgn.setHeader('White', white);
  pgn.setHeader('Black', black);
  pgn.setHeader('Result', game.over.result);
  pgn.setHeader(game.color === 'white' ? 'BlackElo' : 'WhiteElo', String(game.rating));
  if (timeControl) pgn.setHeader('TimeControl', timeControl);
  return {
    source: 'app',
    externalId: game.id,
    pgn: pgn.pgn(),
    white,
    black,
    whiteRating: game.color === 'white' ? null : game.rating,
    blackRating: game.color === 'black' ? null : game.rating,
    result: game.over.result,
    timeControl,
    timeClass: timeClassOfControl(tc),
    playedAt: game.startedAt,
    ...namedOpening(game.startFen, game.moves),
    myColor: game.color,
    startFen: game.startFen,
    moves: game.moves,
    clocksMs: withClocks ? game.clocksMs : game.moves.map(() => null),
  };
}

/** The game as one of the player's own, to be analysed like an imported game. */
export function offlineGameRecord(game: OfflineGame, username: string): GameRecord | null {
  if (!offlineGameEnd(game)) return null;
  return appGameRecord(
    {
      ...game,
      clocksMs: game.moves.map(() => null),
      startedAt: new Date(game.startedAt),
      event: 'Sparring offline game',
    },
    username,
  );
}
