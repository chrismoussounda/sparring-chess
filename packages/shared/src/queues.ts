export const QUEUES = {
  system: 'system',
  sync: 'sync',
  analysis: 'analysis',
  review: 'review',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];
