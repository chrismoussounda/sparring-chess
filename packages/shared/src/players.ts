import type { ScoutRatings } from './scout.js';
export const PLAYER_ORIGINS = ['chesscom', 'sparring'] as const;
export type PlayerOrigin = (typeof PLAYER_ORIGINS)[number];

export const PLAYER_LEVELS = ['new', 'standard'] as const;
export type PlayerLevel = (typeof PLAYER_LEVELS)[number];

export interface ImportView {
  source: 'chesscom' | 'lichess';
  username: string;
  status: 'idle' | 'running' | 'failed';
  error: string | null;
  lastSyncAt: string | null;
  /** The site's own rating per time class, from the player's profile there; null until read. */
  ratings: ScoutRatings | null;
}

export interface PlayerView {
  handle: string;
  displayName: string;
  origin: PlayerOrigin;
  level: PlayerLevel;
  coachSupport: number;
  /** Learning faded its coach support to off: home offers the full coach. */
  levelUp: boolean;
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

export interface LinkPlayerResponse {
  player: PlayerView;
  merged: boolean;
}

export interface LinkRefused {
  error: 'linked' | 'taken' | 'conflict';
  handle?: string;
}

export const PLAYER_NAME_MAX = 24;
export const PLAYER_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} '_.-]*$/u;

// Plain check for the web's first load, which must not pull in zod.
export function parsePlayerName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length <= PLAYER_NAME_MAX && PLAYER_NAME_PATTERN.test(trimmed) ? trimmed : null;
}

const HANDLE_SUFFIX = 'abcdefghjkmnpqrstuvwxyz23456789';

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
