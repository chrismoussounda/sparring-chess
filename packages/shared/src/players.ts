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

export interface ImportView {
  source: 'chesscom' | 'lichess';
  username: string;
  status: 'idle' | 'running' | 'failed';
  error: string | null;
  lastSyncAt: string | null;
}

export interface PlayerView {
  username: string;
  lichessUsername: string | null;
  createdAt: string;
  lastSyncAt: string | null;
  canEdit: boolean;
  imports: ImportView[];
  games: { total: number; analysed: number; pending: number; failed: number };
}

export interface CreatePlayerResponse {
  player: PlayerView;
  /** Only sent when the player is created; the device keeps it to make changes later. */
  token: string | null;
}
