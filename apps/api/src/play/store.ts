import type { PlaySession } from './session.js';

export interface SessionStoreOptions {
  maxSessions?: number;
  /** How long a game with no connected player is kept for a reconnect. */
  idleTtlMs?: number;
}

export class SessionStore {
  private sessions = new Map<string, { session: PlaySession; expiry?: NodeJS.Timeout }>();
  private readonly maxSessions: number;
  private readonly idleTtlMs: number;

  constructor({ maxSessions = 200, idleTtlMs = 10 * 60_000 }: SessionStoreOptions = {}) {
    this.maxSessions = maxSessions;
    this.idleTtlMs = idleTtlMs;
  }

  get size() {
    return this.sessions.size;
  }

  get full() {
    return this.sessions.size >= this.maxSessions;
  }

  add(session: PlaySession) {
    this.sessions.set(session.id, { session });
  }

  /** Takes a game for a connection and stops its expiry. */
  claim(id: string): PlaySession | undefined {
    const entry = this.sessions.get(id);
    if (!entry) return undefined;
    clearTimeout(entry.expiry);
    entry.expiry = undefined;
    return entry.session;
  }

  release(session: PlaySession) {
    const entry = this.sessions.get(session.id);
    if (!entry) return;
    session.detach();
    clearTimeout(entry.expiry);
    entry.expiry = setTimeout(() => this.remove(session), this.idleTtlMs);
  }

  remove(session: PlaySession) {
    const entry = this.sessions.get(session.id);
    clearTimeout(entry?.expiry);
    session.dispose();
    this.sessions.delete(session.id);
  }

  clear() {
    for (const { session } of [...this.sessions.values()]) this.remove(session);
  }
}
