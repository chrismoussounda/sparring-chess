import { z } from 'zod';
import { CAMP_PRINCIPLES, CAMP_VERDICTS, STRUCTURES } from './camp.js';
import { SUPPORTED_LANGUAGES } from './i18n.js';
import { OPENINGS } from './play/openings.js';
import { PERSONALITIES } from './play/strength.js';
import type { SrsGrade } from './srs.js';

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

export const campCardRequestSchema = z.object({
  color: z.enum(['white', 'black']),
  /** From the start to the position to review, the opponent's reply last. */
  moves: z.array(uci).min(1).max(300),
  opening: campTurnRequestSchema.shape.opening,
  elo: campTurnRequestSchema.shape.elo,
  /** The player went wrong here: a card already saved comes back early. */
  missed: z.boolean().optional(),
});
export type CampCardRequest = z.infer<typeof campCardRequestSchema>;

export interface CampCardView extends Omit<CampCardRequest, 'missed'> {
  id: string;
}

/** A camp as the player left it, in progress or finished. */
export const savedCampSchema = z.object({
  color: z.enum(['white', 'black']),
  opening: campTurnRequestSchema.shape.opening,
  elo: campTurnRequestSchema.shape.elo,
  personality: z.enum(['human', 'limited']),
  /** From the start to the position the player is to move in, or to the end of the game. */
  moves: z.array(uci).min(1).max(300),
  /** The verdict and principles of each of the player's moves on that line. */
  judged: z
    .array(
      z.object({
        verdict: z.enum(CAMP_VERDICTS),
        principles: z.array(z.enum(CAMP_PRINCIPLES)),
      }),
    )
    .max(150),
});
export type SavedCamp = z.infer<typeof savedCampSchema>;

export interface SavedCampView extends SavedCamp {
  id: string;
  over: boolean;
  updatedAt: string;
}

/** The settings that tell one camp from another: playing them again resumes the same camp. */
export const campPlan = (camp: Pick<SavedCamp, 'color' | 'opening' | 'elo' | 'personality'>) =>
  `${camp.color}|${camp.opening ?? ''}|${camp.elo}|${camp.personality}`;

export const campGradeSchema = z.object({ verdict: z.enum(CAMP_VERDICTS) });

export interface CampGradeView {
  dueAt: string;
}

/** A sound answer passes the card; a loose one is shaky; a weak one starts it again. */
export const CAMP_GRADES = {
  logical: 'good',
  loose: 'hard',
  inaccurate: 'again',
  mistake: 'again',
} as const satisfies Record<(typeof CAMP_VERDICTS)[number], SrsGrade>;
