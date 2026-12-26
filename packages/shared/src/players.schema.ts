import { z } from 'zod';
import { coachSupportSchema } from './coach/support.js';
import { PLAYER_LEVELS, PLAYER_NAME_MAX, PLAYER_NAME_PATTERN } from './players.js';

export const chessUsernameSchema = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[A-Za-z0-9_-]+$/)
  .transform((u) => u.toLowerCase());

// chess.com and Lichess usernames have no dot, so a Sparring handle never clashes with one.
export const playerHandleSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[A-Za-z0-9_-]{2,30}(\.[A-Za-z0-9]{2,6})?$/)
  .transform((u) => u.toLowerCase());

export const playerNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(PLAYER_NAME_MAX)
  .regex(PLAYER_NAME_PATTERN);

export const createPlayerSchema = z.union([
  z.object({ username: chessUsernameSchema }),
  z.object({ name: playerNameSchema, new: z.literal(true) }),
]);

export const updatePlayerSchema = z
  .object({
    level: z.enum(PLAYER_LEVELS).optional(),
    coachSupport: coachSupportSchema.optional(),
    levelUp: z.literal(false).optional(),
  })
  .refine((u) => Object.values(u).some((v) => v !== undefined));

export const LINK_SOURCES = ['chesscom', 'lichess'] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];

export const syncPlayerSchema = z.object({ older: z.boolean().default(false) }).nullish();

export const linkPlayerSchema = z.object({
  source: z.enum(LINK_SOURCES),
  username: chessUsernameSchema,
});
