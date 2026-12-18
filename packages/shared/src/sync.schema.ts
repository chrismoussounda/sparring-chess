import { z } from 'zod';

export const SYNC_PUSH_MAX = 500;
export const SYNC_PULL_LIMIT = 500;

const syncRowSchema = z.record(z.string().max(64), z.unknown());

export const syncChangeSchema = z.object({
  table: z.string().max(64),
  key: syncRowSchema,
  /** Null for a deleted row. */
  row: syncRowSchema.nullable(),
  changedAt: z.iso.datetime({ offset: true }),
});
export type SyncChangeInput = z.infer<typeof syncChangeSchema>;

export const syncPushSchema = z.object({
  device: z.string().min(1).max(64),
  changes: syncChangeSchema.array().max(SYNC_PUSH_MAX),
});

export const syncPullQuerySchema = z.object({
  since: z
    .string()
    .regex(/^\d{1,18}\.\d{1,18}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(SYNC_PULL_LIMIT).default(SYNC_PULL_LIMIT),
});

export interface SyncPullResponse {
  changes: SyncChangeInput[];
  cursor: string;
  more: boolean;
}

export type SyncRejection =
  'unknown-table' | 'invalid' | 'forbidden' | 'stale' | 'missing-parent' | 'conflict' | 'duplicate';

export interface SyncPushResponse {
  applied: number;
  rejected: {
    table: string;
    key: Record<string, unknown>;
    reason: SyncRejection;
    existingId?: string;
  }[];
}
