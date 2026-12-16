import { z } from 'zod';
import { adaptiveLevelSchema } from '../adaptive.js';
import { guideKindSchema, guideQuestionSchema } from '../coach/guide.js';
import { suggestionSchema } from '../coach/human.js';
import { moveReasonTextSchema } from '../coach/reason.js';
import { coachLevelSchema, coachToneSchema } from '../coach/settings.js';
import { MOVE_CLASSES } from '../eval/classify.js';
import { playerHandleSchema } from '../players.schema.js';
import { SUPPORTED_LANGUAGES } from '../i18n.js';
import { REPLAY_GOALS, REVENGE_OUTCOMES } from '../revenge.js';
import { SCOUT_SOURCES } from '../scout.js';
import {
  MAX_RATING,
  MIN_RATING,
  OPPORTUNITY_LEVELS,
  OPPORTUNITY_MODES,
  PERSONALITIES,
} from './strength.js';
import { timeControlSchema } from './time-control.schema.js';

const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
const side = z.enum(['white', 'black']);

export const coachSettingsSchema = z.object({
  level: coachLevelSchema,
  tone: coachToneSchema,
  lang: z.enum(SUPPORTED_LANGUAGES),
  /** Everyday words and shorter answers, for beginners. */
  simple: z.boolean().optional(),
  /** Guided questions before some of the player's moves. */
  guide: z.boolean().optional(),
});
export type CoachSettings = z.infer<typeof coachSettingsSchema>;
export const COACH_OFF: CoachSettings = { level: 'off', tone: 'encouraging', lang: 'en' };

export const revengeStartSchema = z.object({
  /** The mistake to meet again; without it or a pitfall the server picks a target itself. */
  mistakeId: z.uuid().optional(),
  /** A common mistake at the player's level, in one of their openings, to meet before making it. */
  pitfallId: z.uuid().optional(),
  /** Start on the mistake's position, with the past game's time control and clocks. */
  jump: z.boolean().optional(),
});
export type RevengeStart = z.infer<typeof revengeStartSchema>;

export const imitateStartSchema = z.object({
  scoutId: z.uuid(),
});
export type ImitateStart = z.infer<typeof imitateStartSchema>;

export const gameStartSchema = z.object({
  type: z.literal('game.start'),
  mode: z.enum(['normal', 'adaptive']).default('normal'),
  color: z.enum(['white', 'black', 'random']),
  rating: z.number().int().min(MIN_RATING).max(MAX_RATING),
  personality: z.enum(PERSONALITIES).default('limited'),
  opportunity: z.enum(OPPORTUNITY_MODES).default('off'),
  opportunityLevel: z.enum(OPPORTUNITY_LEVELS).default('normal'),
  timeControl: timeControlSchema.nullable(),
  startFen: z.string().max(100).optional(),
  /** Moves played from startFen before the game begins, e.g. an opening line. */
  moves: z.array(uci).max(60).default([]),
  coach: coachSettingsSchema.default(COACH_OFF),
  /** Steers the game toward one of the player's past mistakes; needs the device token. */
  revenge: revengeStartSchema.optional(),
  /** The opponent plays like a scouted player: their openings, their style, their clock. */
  imitate: imitateStartSchema.optional(),
  /** The player's device token: a browser socket cannot send an Authorization header. */
  token: z.string().min(1).max(128).optional(),
  /** Which of the signed-in account's players this is, like the x-sparring-player header. */
  player: playerHandleSchema.optional().catch(undefined),
});
export type GameStart = z.input<typeof gameStartSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  gameStartSchema,
  z.object({ type: z.literal('game.resume'), gameId: z.string().min(1).max(64) }),
  z.object({
    type: z.literal('move'),
    uci,
    clockMs: z.number().int().nonnegative().optional(),
    /** Answer with `move.warning` instead of playing a move the beginner coach would warn about. */
    ask: z.boolean().optional(),
    /** Why the player chose the move, said before playing it: the coach judges the idea. */
    reason: moveReasonTextSchema.optional(),
  }),
  z.object({ type: z.literal('takeback') }),
  z.object({ type: z.literal('resign') }),
  z.object({ type: z.literal('draw.offer') }),
  z.object({ type: z.literal('revenge.help') }),
  z.object({ type: z.literal('coach.settings'), coach: coachSettingsSchema }),
  /** The player's answer to a guided question, judged on the device. */
  z.object({
    type: z.literal('guide.answer'),
    ply: z.number().int().nonnegative(),
    kind: guideKindSchema,
    correct: z.boolean(),
  }),
  z.object({
    type: z.literal('coach.ask'),
    id: z.string().min(1).max(32),
    question: z.string().trim().min(1).max(500),
  }),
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

/** A move held back by the beginner coach: the player plays it anyway or takes it back. */
export const moveWarningSchema = z.object({
  uci,
  /** The opponent's mating move in SAN, when the move allows one. */
  mate: z.string().nullable(),
  /** The player's pieces left to be taken, most valuable first. */
  hanging: z.array(z.object({ square: z.string(), piece: z.enum(['p', 'n', 'b', 'r', 'q']) })),
  loss: z.number().int().nonnegative(),
});
export type MoveWarning = z.infer<typeof moveWarningSchema>;

/** What the opponent's best line wins after a blunder; null when it only worsens the position. */
export const REFUTATION_WINS = ['mate', 'q', 'r', 'b', 'n', 'p', 'material'] as const;
export type RefutationWin = (typeof REFUTATION_WINS)[number];

/** Why a blunder the player takes back lost: the move at `ply`, then the opponent's line. */
export const blunderExplainSchema = z.object({
  ply: z.number().int().nonnegative(),
  uci,
  line: z.array(uci).min(1).max(10),
  wins: z.enum(REFUTATION_WINS).nullable(),
});
export type BlunderExplain = z.infer<typeof blunderExplainSchema>;

export const moveReviewSchema = z.object({
  /** 1-based index of the move in the game's move list, setup moves included. */
  ply: z.number().int().positive(),
  class: z.enum(MOVE_CLASSES),
  /** Win chances of the mover before and after the move, 0–100. */
  winBefore: z.number(),
  winAfter: z.number(),
  accuracy: z.number(),
  best: uci.nullable(),
  bestSan: z.string().nullable(),
  /** Near-best moves for a human, the human best move first. */
  suggestions: z.array(suggestionSchema).default([]),
});
export type MoveReview = z.infer<typeof moveReviewSchema>;

export const coachSourceSchema = z.enum(['template', 'cache', 'llm', 'facts']);
export const coachMessageSchema = z.object({
  /** `ply-<n>` for a move comment, the client's id for an answer. */
  id: z.string(),
  ply: z.number().int().positive().nullable(),
  question: z.string().nullable(),
  text: z.string(),
  source: coachSourceSchema,
});
export type CoachMessage = z.infer<typeof coachMessageSchema>;

export const opportunityViewSchema = z.object({
  /** The ply of the opponent's move that offered the chance. */
  ply: z.number().int().positive(),
  move: z.string(),
  reply: z.string(),
  theme: z.string(),
  /** Null until the player has answered. */
  taken: z.boolean().nullable(),
});
export type OpportunityView = z.infer<typeof opportunityViewSchema>;

const revengeTargetBase = {
  color: side,
  /** 1-based ply of the move to find. */
  ply: z.number().int().positive(),
  /** The wrong move, in SAN: the player's own then, or the one players at their level often choose. */
  move: z.string(),
  fen: z.string(),
  /** In SAN. */
  best: z.string(),
  allowed: z.array(z.string()),
  missed: z.array(z.string()),
};

export const revengeTargetSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('mistake'),
    mistakeId: z.string(),
    /** ISO date. */
    playedAt: z.string(),
    opponent: z.string(),
    /** What to reach from the position, by the player's chances there; null when it was lost. */
    goal: z.enum(REPLAY_GOALS).nullable().optional(),
    ...revengeTargetBase,
  }),
  z.object({
    kind: z.literal('pitfall'),
    pitfallId: z.string(),
    /** Share of Lichess players at the rating who choose the wrong move, from 0 to 1. */
    share: z.number().min(0).max(1),
    /** The Lichess rating group the share comes from. */
    rating: z.number().int().nonnegative(),
    ...revengeTargetBase,
  }),
]);
export type RevengeTarget = z.infer<typeof revengeTargetSchema>;

/** The game stopped, clock included, on a position close to the target; the player's move ends it. */
export const revengePauseSchema = z.object({
  ply: z.number().int().nonnegative(),
  distance: z.number().nonnegative(),
});
export type RevengePause = z.infer<typeof revengePauseSchema>;

export const revengeResultSchema = z.object({
  ply: z.number().int().positive(),
  outcome: z.enum(REVENGE_OUTCOMES),
  /** In SAN. */
  played: z.string(),
  /** The position the player answered in, which a takeback may since have undone. */
  fen: z.string(),
  helped: z.boolean().optional(),
});
export type RevengeResult = z.infer<typeof revengeResultSchema>;

export const revengeViewSchema = z.object({
  target: revengeTargetSchema.nullable(),
  pause: revengePauseSchema.nullable(),
  result: revengeResultSchema.nullable(),
  /** The ply where the opponent's move took the game off the past line and out of the opening books. */
  left: z.number().int().positive().nullable(),
});
export type RevengeView = z.infer<typeof revengeViewSchema>;

export const gameSnapshotSchema = z.object({
  gameId: z.string(),
  color: side,
  rating: z.number(),
  personality: z.enum(PERSONALITIES),
  opportunity: z.enum(OPPORTUNITY_MODES),
  opportunities: z.array(opportunityViewSchema),
  timeControl: timeControlSchema.nullable(),
  startFen: z.string(),
  /** Number of leading moves that were set up before the game and cannot be taken back. */
  setupPlies: z.number().int().nonnegative(),
  moves: z.array(uci),
  clocks: clocksSchema,
  over: gameOverSchema.nullable(),
  coach: coachSettingsSchema,
  reviews: z.array(moveReviewSchema),
  comments: z.array(coachMessageSchema),
  /** Stockfish played the last move because Maia did not answer. */
  standIn: z.boolean().optional(),
  revenge: revengeViewSchema.nullable(),
  imitate: z
    .object({ source: z.enum(SCOUT_SOURCES), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  adaptive: z.boolean().optional(),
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
  'revenge-unavailable',
  'imitate-unavailable',
  'adaptive-unavailable',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('game.started'), game: gameSnapshotSchema }),
  z.object({ type: z.literal('move.ack'), uci, clocks: clocksSchema }),
  z.object({ type: z.literal('move.warning'), warning: moveWarningSchema }),
  /** Sent before `takeback.done` when the move taken back was a blunder. */
  z.object({ type: z.literal('blunder.explain'), explain: blunderExplainSchema }),
  /** Asked before the player's move at `ply` (the number of moves played so far). */
  z.object({
    type: z.literal('guide.question'),
    ply: z.number().int().nonnegative(),
    question: guideQuestionSchema,
  }),
  z.object({
    type: z.literal('engine.move'),
    uci,
    clocks: clocksSchema,
    standIn: z.boolean().optional(),
  }),
  z.object({ type: z.literal('opportunity.offered'), opportunity: opportunityViewSchema }),
  z.object({
    type: z.literal('opportunity.result'),
    ply: z.number().int().positive(),
    taken: z.boolean(),
  }),
  z.object({ type: z.literal('takeback.done'), moves: z.array(uci), clocks: clocksSchema }),
  z.object({ type: z.literal('draw.declined') }),
  z.object({ type: z.literal('game.over'), over: gameOverSchema, clocks: clocksSchema }),
  z.object({ type: z.literal('error'), code: errorCodeSchema }),
  z.object({ type: z.literal('move.review'), review: moveReviewSchema }),
  z.object({
    type: z.literal('coach.delta'),
    id: z.string(),
    ply: z.number().int().positive().nullable(),
    question: z.string().nullable(),
    text: z.string(),
  }),
  z.object({ type: z.literal('coach.done'), message: coachMessageSchema }),
  z.object({ type: z.literal('revenge.target'), target: revengeTargetSchema }),
  z.object({ type: z.literal('revenge.pause'), pause: revengePauseSchema, clocks: clocksSchema }),
  z.object({ type: z.literal('revenge.result'), result: revengeResultSchema }),
  z.object({ type: z.literal('revenge.left'), ply: z.number().int().positive() }),
  z.object({
    type: z.literal('adaptive.level'),
    previous: z.number().int(),
    level: adaptiveLevelSchema,
  }),
  // Milestones the finished game earned for the first time.
  z.object({
    type: z.literal('badges'),
    badges: z.array(z.object({ key: z.string(), earnedAt: z.string() })),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
