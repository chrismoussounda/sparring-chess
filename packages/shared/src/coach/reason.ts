import { z } from 'zod';
import { MOVE_CLASSES } from '../eval/classify.js';

export const MOVE_REASON_MAX = 300;
export const moveReasonTextSchema = z.string().trim().min(1).max(MOVE_REASON_MAX);

/** What the engine made of a move the player explained. */
export const reasonVerdictSchema = z.object({
  class: z.enum(MOVE_CLASSES),
  /** The engine's move in SAN, when it differs from the one played. */
  best: z.string().nullable(),
});
export type ReasonVerdict = z.infer<typeof reasonVerdictSchema>;

/** The player's reason for one of their moves, with the coach's answer. */
export const moveReasonSchema = z.object({
  ply: z.number().int().positive(),
  text: z.string(),
  comment: z.string(),
  verdict: reasonVerdictSchema,
});
export type MoveReason = z.infer<typeof moveReasonSchema>;

/** Newcomers are asked why about once every this many of their moves. */
export const REASON_EVERY = 5;
/** Below this on the clock, the coach never asks: thinking out loud costs time. */
export const REASON_MIN_CLOCK_MS = 60_000;

/** Whether the coach asks the player why before their next move. */
export function asksForReason(input: {
  newcomer: boolean;
  /** Moves the player has made so far in the game. */
  playerMoves: number;
  clockMs: number | null;
}): boolean {
  if (!input.newcomer) return false;
  if (input.clockMs !== null && input.clockMs < REASON_MIN_CLOCK_MS) return false;
  return input.playerMoves > 0 && input.playerMoves % REASON_EVERY === 0;
}
