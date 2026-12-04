import { z } from 'zod';
import { chessUsernameSchema } from './players.schema.js';
import { SCOUT_DEPTHS, SCOUT_SOURCES } from './scout.js';

export const scoutRequestSchema = z.object({
  source: z.enum(SCOUT_SOURCES),
  username: chessUsernameSchema,
  depth: z.enum(SCOUT_DEPTHS),
});
