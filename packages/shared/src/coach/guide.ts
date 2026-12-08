import { z } from 'zod';

/** Questions the coach asks before some of a new player's moves in guided games. */
export const GUIDE_KINDS = ['attacked', 'free', 'king', 'threat'] as const;
export const guideKindSchema = z.enum(GUIDE_KINDS);
export type GuideKind = z.infer<typeof guideKindSchema>;

const squares = z.array(z.string().regex(/^[a-h][1-8]$/)).max(8);

/** A question with its answer; the player's side has the move. */
export const guideQuestionSchema = z.discriminatedUnion('kind', [
  /** The player's pieces (not the king or pawns) the opponent attacks; empty: nothing. */
  z.object({ kind: z.literal('attacked'), answer: squares }),
  /** Enemy pieces the player can take for free; empty: nothing. */
  z.object({ kind: z.literal('free'), answer: squares }),
  z.object({ kind: z.literal('king'), answer: z.object({ safe: z.boolean() }) }),
  /** The opponent's threats in SAN, among `choices`. */
  z.object({
    kind: z.literal('threat'),
    answer: z.array(z.string().max(10)).max(4),
    choices: z.array(z.string().max(10)).max(4),
  }),
]);
export type GuideQuestion = z.infer<typeof guideQuestionSchema>;

/** A kind is left out once the player's last answers to it were all right. */
export const GUIDE_MASTERED_AFTER = 3;

/** The chance of a question before a move: about 1 in 4 at full coach support, none at 0. */
export const guideRate = (support: number) => Math.max(0, Math.min(3, support)) / 12;
