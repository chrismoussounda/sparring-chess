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
  /** The player's games from this site. */
  games: number;
  /** The site has older games that were not imported. */
  more: boolean;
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
  games: {
    total: number;
    analysed: number;
    pending: number;
    failed: number;
    secondsPerGame: number | null;
  };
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

const PACE_SAMPLE = 11;

/**
 * Seconds the worker takes per game, from when the latest games finished (newest first): the median
 * gap, so one idle stretch between imports does not count. Null with too few games, or when the
 * worker has not finished one for long enough that the pace no longer says when the rest will be done.
 */
export function analysisPace(finishedAt: number[], now: number): number | null {
  if (finishedAt.length < 3) return null;
  const gaps = finishedAt
    .slice(0, PACE_SAMPLE)
    .slice(1)
    .map((at, i) => finishedAt[i]! - at)
    .sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)]!;
  if (now - finishedAt[0]! > Math.max(5 * 60_000, 10 * median)) return null;
  return Math.max(1, Math.round(median / 1000));
}
