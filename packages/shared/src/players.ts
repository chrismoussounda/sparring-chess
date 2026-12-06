export const PLAYER_ORIGINS = ['chesscom', 'sparring'] as const;
export type PlayerOrigin = (typeof PLAYER_ORIGINS)[number];

/** `new` turns on the beginner defaults: coach mode, daily plan and Progress layout. */
export const PLAYER_LEVELS = ['new', 'standard'] as const;
export type PlayerLevel = (typeof PLAYER_LEVELS)[number];

export interface ImportView {
  source: 'chesscom' | 'lichess';
  username: string;
  status: 'idle' | 'running' | 'failed';
  error: string | null;
  lastSyncAt: string | null;
}

export interface PlayerView {
  handle: string;
  displayName: string;
  origin: PlayerOrigin;
  level: PlayerLevel;
  chesscomUsername: string | null;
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

/** `player` is the one the device acts for from now on: after a merge, the other player. */
export interface LinkPlayerResponse {
  player: PlayerView;
  merged: boolean;
}

/**
 * Why a link answered 409: this player already has another username there (`linked`), another
 * player has it and this request cannot change that one (`taken`, with its handle), or both
 * players have different usernames on the other site (`conflict`).
 */
export interface LinkRefused {
  error: 'linked' | 'taken' | 'conflict';
  handle?: string;
}

const HANDLE_SUFFIX = 'abcdefghjkmnpqrstuvwxyz23456789';

/** `Ana Lucía` → `ana-lucia.k7`: the name as a URL slug, a dot and a random suffix. */
export function handleFromName(
  name: string,
  suffixLength = 2,
  random: () => number = Math.random,
): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20)
    .replace(/-+$/, '');
  let suffix = '';
  for (let i = 0; i < suffixLength; i++)
    suffix += HANDLE_SUFFIX[Math.floor(random() * HANDLE_SUFFIX.length)];
  return `${slug.length >= 2 ? slug : `player${slug}`}.${suffix}`;
}
