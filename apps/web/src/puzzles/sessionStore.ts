import { SESSION_IDLE_MS } from '@sparring/shared';
import { readStorage, writeStorage } from '../storage.js';

export interface StoredSession {
  username: string;
  focus: string | null;
  startedAt: number;
  lastAt: number;
}

const STORAGE_KEY = 'sparring.puzzleSession';

export function parseSession(raw: string | null): StoredSession | null {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return null;
    const { username, focus = null, startedAt, lastAt } = saved as Record<string, unknown>;
    return typeof username === 'string' &&
      (focus === null || typeof focus === 'string') &&
      typeof startedAt === 'number' &&
      typeof lastAt === 'number'
      ? { username, focus, startedAt, lastAt }
      : null;
  } catch {
    return null;
  }
}

/** A weakness (`kind|key`) or a Lichess theme (`theme|name`) being trained, so each training set gets its own session like Lichess's per-theme ones. */
export function focusOf(
  focus: { kind: string; key: string } | null,
  theme: string | null = null,
): string | null {
  return theme ? `theme|${theme}` : focus ? `${focus.kind}|${focus.key}` : null;
}

/** The stored session of this player and training set, or a new one when it was left idle or never started. */
export function resumeSession(
  saved: StoredSession | null,
  username: string,
  focus: string | null,
  now: number,
): StoredSession {
  return saved &&
    saved.username === username &&
    saved.focus === focus &&
    now - saved.lastAt < SESSION_IDLE_MS
    ? saved
    : { username, focus, startedAt: now, lastAt: now };
}

export function currentSession(
  username: string,
  focus: string | null,
  now = Date.now(),
): StoredSession {
  const session = resumeSession(parseSession(readStorage(STORAGE_KEY)), username, focus, now);
  writeStorage(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function startSession(
  username: string,
  focus: string | null,
  now = Date.now(),
): StoredSession {
  const session = { username, focus, startedAt: now, lastAt: now };
  writeStorage(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function touchSession(session: StoredSession, now = Date.now()) {
  writeStorage(STORAGE_KEY, JSON.stringify({ ...session, lastAt: now }));
}
