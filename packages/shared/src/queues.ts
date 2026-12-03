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
