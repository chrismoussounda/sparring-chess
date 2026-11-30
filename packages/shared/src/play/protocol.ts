import { z } from 'zod';
import { MAX_RATING, MIN_RATING } from './strength.js';
import { timeControlSchema } from './time-control.js';

const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
const side = z.enum(['white', 'black']);

export const gameStartSchema = z.object({
  type: z.literal('game.start'),
  mode: z.literal('normal').default('normal'),
  color: z.enum(['white', 'black', 'random']),
  rating: z.number().int().min(MIN_RATING).max(MAX_RATING),
  timeControl: timeControlSchema.nullable(),
  startFen: z.string().max(100).optional(),
  /** Moves played from startFen before the game begins, e.g. an opening line. */
  moves: z.array(uci).max(60).default([]),
});
export type GameStart = z.input<typeof gameStartSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  gameStartSchema,
  z.object({ type: z.literal('game.resume'), gameId: z.string().min(1).max(64) }),
  z.object({
    type: z.literal('move'),
    uci,
    clockMs: z.number().int().nonnegative().optional(),
  }),
  z.object({ type: z.literal('takeback') }),
  z.object({ type: z.literal('resign') }),
  z.object({ type: z.literal('draw.offer') }),
]);
export type ClientMessage = z.input<typeof clientMessageSchema>;

export const clocksSchema = z
  .object({
    white: z.number(),
    black: z.number(),
    /** Side whose clock was running when the message was sent. */
    running: side.nullable(),
  })
  .nullable();
export type Clocks = z.infer<typeof clocksSchema>;

export const gameOverReasonSchema = z.enum([
  'checkmate',
  'stalemate',
  'insufficient-material',
  'threefold',
  'fifty-move',
  'resign',
  'timeout',
  'timeout-vs-insufficient',
  'agreement',
]);
export type GameOverReason = z.infer<typeof gameOverReasonSchema>;

export const gameResultSchema = z.enum(['1-0', '0-1', '1/2-1/2']);
export type GameResult = z.infer<typeof gameResultSchema>;

export const gameOverSchema = z.object({
  result: gameResultSchema,
  reason: gameOverReasonSchema,
});
export type GameOver = z.infer<typeof gameOverSchema>;

export const gameSnapshotSchema = z.object({
  gameId: z.string(),
  color: side,
  rating: z.number(),
  timeControl: timeControlSchema.nullable(),
  startFen: z.string(),
  /** Number of leading moves that were set up before the game and cannot be taken back. */
  setupPlies: z.number().int().nonnegative(),
  moves: z.array(uci),
  clocks: clocksSchema,
  over: gameOverSchema.nullable(),
});
export type GameSnapshot = z.infer<typeof gameSnapshotSchema>;

export const errorCodeSchema = z.enum([
  'bad-message',
  'no-game',
  'game-not-found',
  'game-taken',
  'invalid-position',
  'invalid-move',
  'not-your-turn',
  'game-over',
  'engine-unavailable',
  'busy',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('game.started'), game: gameSnapshotSchema }),
  z.object({ type: z.literal('move.ack'), uci, clocks: clocksSchema }),
  z.object({ type: z.literal('engine.move'), uci, clocks: clocksSchema }),
  z.object({ type: z.literal('takeback.done'), moves: z.array(uci), clocks: clocksSchema }),
  z.object({ type: z.literal('draw.declined') }),
  z.object({ type: z.literal('game.over'), over: gameOverSchema, clocks: clocksSchema }),
  z.object({ type: z.literal('error'), code: errorCodeSchema }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
