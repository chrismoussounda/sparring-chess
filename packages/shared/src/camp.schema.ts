import { z } from 'zod';
import { CAMP_PRINCIPLES, CAMP_VERDICTS, STRUCTURES } from './camp.js';
import { SUPPORTED_LANGUAGES } from './i18n.js';
import { OPENINGS } from './play/openings.js';
import { PERSONALITIES } from './play/strength.js';

const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

export const campTurnRequestSchema = z.object({
  color: z.enum(['white', 'black']),
  /** Every move from the start; when the last one is the player's, it is judged and answered. */
  moves: z.array(uci).max(300),
  opening: z
    .enum(OPENINGS.map((o) => o.id) as [string, ...string[]])
    .nullable()
    .default(null),
  /** The opponent's rating, on the chess.com scale. */
  elo: z.number().int().min(400).max(3000),
  personality: z.enum(PERSONALITIES).default('human'),
  language: z.enum(SUPPORTED_LANGUAGES),
});
export type CampTurnRequest = z.infer<typeof campTurnRequestSchema>;

const campMoveSchema = z.object({ uci, san: z.string() });

export const campTurnSchema = z.object({
  judged: campMoveSchema
    .extend({
      verdict: z.enum(CAMP_VERDICTS),
      principles: z.array(z.enum(CAMP_PRINCIPLES)),
      drop: z.number(),
      best: campMoveSchema.nullable(),
      text: z.string(),
    })
    .nullable(),
  reply: campMoveSchema.extend({ text: z.string() }).nullable(),
  /** Other replies players of the opponent's rating choose here, most played first. */
  branches: z.array(campMoveSchema.extend({ share: z.number() })),
  brief: z.object({
    structure: z.object({ id: z.enum(STRUCTURES), mine: z.boolean() }).nullable(),
    lines: z.array(z.string()),
  }),
  over: z.boolean(),
});
export type CampTurn = z.infer<typeof campTurnSchema>;
