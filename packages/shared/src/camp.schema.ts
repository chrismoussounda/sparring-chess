import { z } from 'zod';
import { CAMP_PRINCIPLES, CAMP_VERDICTS, STRUCTURES } from './camp.js';
import { SUPPORTED_LANGUAGES } from './i18n.js';
import { OPENINGS } from './play/openings.js';
import { PERSONALITIES } from './play/strength.js';
import type { RepertoireColor } from './repertoire.js';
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

export const CAMP_MAX_TIME_MS = 86_400_000;
const exercise = { timeMs: z.number().int().min(0).max(CAMP_MAX_TIME_MS) };

export const campDecideSchema = z.object({
  slot: z.string().min(1).max(200),
  uci,
  /** The player asked what the opponent's move does. */
  hinted: z.boolean().default(false),
  language: z.enum(SUPPORTED_LANGUAGES),
  ...exercise,
});
export type CampDecideRequest = z.input<typeof campDecideSchema>;

/** A position just past the programme's lines, with two or three moves to choose from. */
export interface CampDecision {
  /** Names the question for its answer. */
  slot: string;
  /** From the start to the position, the opponent's reply last. */
  moves: string[];
  options: { uci: string; san: string }[];
  /** What the opponent's move does, then what the position asks for. */
  hint: string[];
}

export interface CampDecideAnswer {
  correct: boolean;
  best: { uci: string; san: string };
  text: string;
  /** On a wrong move, the opponent's best line against it, in SAN. */
  refutation: string[];
}

export const campGameStageSchema = z.object({ stage: z.enum(['play', 'finish']) });
export type CampGameStage = z.infer<typeof campGameStageSchema>['stage'];

/** The verdicts and advice a game keeps: all of it, the verdicts alone, then nothing. */
export const CAMP_HELPS = ['full', 'verdict', 'none'] as const;
export type CampHelp = (typeof CAMP_HELPS)[number];

export interface CampGame {
  /** Names a won position to win; null for a game of the opening. */
  key: string | null;
  color: RepertoireColor;
  /** Where the game starts, from the first move. */
  moves: string[];
  elo: number;
  help: CampHelp;
  /** The player's own game a won position comes from. */
  from: { white: string; black: string; playedAt: string } | null;
}

/** A player may give up a game of the opening once they have played this many moves in it. */
export const CAMP_RESIGN_MOVES = 15;

export const campGameResultSchema = campGameStageSchema.extend({
  key: z.string().min(1).max(100).nullable(),
  moves: z.array(uci).min(1).max(300),
  resigned: z.boolean().default(false),
  ...exercise,
});
export type CampGameResult = z.input<typeof campGameResultSchema>;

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
