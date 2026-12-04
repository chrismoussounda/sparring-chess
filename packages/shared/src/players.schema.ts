import { z } from 'zod';

export const chessUsernameSchema = z
  .string()
  .trim()
  .min(2)
  .max(30)
  .regex(/^[A-Za-z0-9_-]+$/)
  .transform((u) => u.toLowerCase());

export const createPlayerSchema = z.object({ username: chessUsernameSchema });

export const updatePlayerSchema = z.object({
  lichessUsername: chessUsernameSchema.nullable(),
});
