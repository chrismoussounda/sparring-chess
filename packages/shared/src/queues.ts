export const QUEUES = {
  system: 'system',
  sync: 'sync',
  analysis: 'analysis',
  profile: 'profile',
  review: 'review',
  puzzles: 'puzzles',
  scout: 'scout',
  endgames: 'endgames',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/**
 * Both the worker and the API queue endgame scans: one job per player, retried with back-off when
 * a tablebase probe fails.
 */
export const endgameScanJob = (playerId: string) => ({
  jobId: `endgames-${playerId}`,
  attempts: 5,
  backoff: { type: 'exponential', delay: 60_000 },
  removeOnComplete: true,
  removeOnFail: true,
});
