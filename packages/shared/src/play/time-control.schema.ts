import { z } from 'zod';

export const timeControlSchema = z.object({
  initialMs: z
    .number()
    .int()
    .min(60_000)
    .max(180 * 60_000),
  incrementMs: z.number().int().min(0).max(60_000),
});
