export const QUEUES = {
  system: 'system',
  sync: 'sync',
  analysis: 'analysis',
  profile: 'profile',
  review: 'review',
  puzzles: 'puzzles',
  scout: 'scout',
  endgames: 'endgames',
  skills: 'skills',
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

/**
 * Both the worker and the API queue analyses: one job per player, each analysing one game. A
 * failed run is retried, else the player's other games would wait for the next import.
 */
export const analysisJob = (playerId: string) => ({
  jobId: `analyse-${playerId}`,
  attempts: 3,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: true,
});

/**
 * Lesson and puzzle attempts (API) and analyses (worker) rebuild the skill map; the delay lets a
 * burst of attempts share one rebuild.
 */
export const skillsJob = (playerId: string) => ({
  jobId: `skills-${playerId}`,
  delay: 3000,
  removeOnComplete: true,
  removeOnFail: true,
});

/**
 * Set on every request for a rebuild and cleared when one starts: the fixed id refuses a request
 * while that player's rebuild runs, so the worker queues another if it is still set at the end.
 */
export const skillsAgainKey = (playerId: string) => `sparring:skills-again:${playerId}`;

/** The same for a player's sync: a link made while one runs is imported right after it. */
export const syncAgainKey = (playerId: string) => `sparring:sync-again:${playerId}`;
