import { z } from 'zod';
import { lessonAttemptSchema } from './lessons/types.js';
import { visionGameSchema, visionScoreSchema } from './vision/games.js';

/** A lesson run or a vision game finished while offline, sent later with when it was played. */
export const learnSyncSchema = z.object({
  lessons: lessonAttemptSchema
    .extend({ id: z.string().max(64), at: z.iso.datetime() })
    .array()
    .max(50)
    .default([]),
  vision: visionScoreSchema
    .extend({ game: visionGameSchema, at: z.iso.datetime() })
    .array()
    .max(100)
    .default([]),
});
export type LearnSyncInput = z.input<typeof learnSyncSchema>;
export type QueuedLessonAttempt = z.infer<typeof learnSyncSchema>['lessons'][number];
export type QueuedVisionScore = z.infer<typeof learnSyncSchema>['vision'][number];

export interface LearnSyncResult {
  lessons: number;
  vision: number;
}
