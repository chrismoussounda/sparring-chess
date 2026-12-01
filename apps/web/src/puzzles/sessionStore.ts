import { SESSION_IDLE_MS } from '@sparring/shared';
import { readStorage, writeStorage } from '../storage.js';

export interface StoredSession {
  username: string;
  startedAt: number;
  lastAt: number;
}

const STORAGE_KEY = 'sparring.puzzleSession';

export function parseSession(raw: string | null): StoredSession | null {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return null;
    const { username, startedAt, lastAt } = saved as Record<string, unknown>;
    return typeof username === 'string' &&
      typeof startedAt === 'number' &&
      typeof lastAt === 'number'
      ? { username, startedAt, lastAt }
      : null;
  } catch {
    return null;
  }
}

/** The stored session of this player, or a new one when it was left idle or never started. */
export function resumeSession(saved: StoredSession | null, username: string, now: number) {
  return saved && saved.username === username && now - saved.lastAt < SESSION_IDLE_MS
    ? saved
    : { username, startedAt: now, lastAt: now };
}

export function currentSession(username: string, now = Date.now()): StoredSession {
  const session = resumeSession(parseSession(readStorage(STORAGE_KEY)), username, now);
  writeStorage(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function startSession(username: string, now = Date.now()): StoredSession {
  const session = { username, startedAt: now, lastAt: now };
  writeStorage(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function touchSession(session: StoredSession, now = Date.now()) {
  writeStorage(STORAGE_KEY, JSON.stringify({ ...session, lastAt: now }));
}
