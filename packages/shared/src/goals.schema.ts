import { z } from 'zod';
import { TIME_CLASSES, type TimeClass } from './games/record.js';

const target = (max: number) => z.number().int().min(1).max(max);
const ratedClasses = TIME_CLASSES.filter((c) => c !== 'daily') as Exclude<TimeClass, 'daily'>[];

export const goalInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('rating'),
    target: z.number().int().min(100).max(3500),
    timeClass: z.enum(
      ratedClasses as [Exclude<TimeClass, 'daily'>, ...Exclude<TimeClass, 'daily'>[]],
    ),
  }),
  z.object({ kind: z.literal('clean-games'), target: target(50) }),
  z.object({ kind: z.literal('puzzles-week'), target: target(500) }),
  z.object({ kind: z.literal('accuracy'), target: target(99) }),
  z.object({ kind: z.literal('fix-mistakes'), target: target(200) }),
]);
