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
