import type { PlaySession } from './session.js';

export interface SessionOwner {
  evict(): void;
}

export interface SessionStoreOptions {
  maxSessions?: number;
  /** Games one address may hold, so a single client cannot take every slot. */
  maxPerClient?: number;
  /** How long a game with no connected player is kept for a reconnect. */
  idleTtlMs?: number;
}

export class SessionStore {
  private sessions = new Map<
    string,
    { session: PlaySession; client: string; owner?: SessionOwner; expiry?: NodeJS.Timeout }
  >();
  private readonly maxSessions: number;
  private readonly maxPerClient: number;
  private readonly idleTtlMs: number;

  constructor({
    maxSessions = 200,
    maxPerClient = 5,
    idleTtlMs = 10 * 60_000,
  }: SessionStoreOptions = {}) {
    this.maxSessions = maxSessions;
    this.maxPerClient = maxPerClient;
    this.idleTtlMs = idleTtlMs;
  }

  get size() {
    return this.sessions.size;
  }

  get full() {
    return this.sessions.size >= this.maxSessions;
  }

  /**
   * Whether a client may start one more game. At its limit, its oldest game no device is
   * connected to makes way; with every one of them connected, it may not.
   */
  roomFor(client: string): boolean {
    const own = [...this.sessions.values()].filter((e) => e.client === client);
    if (own.length < this.maxPerClient) return true;
    const idle = own.find((e) => !e.owner);
    if (!idle) return false;
    this.remove(idle.session);
    return true;
  }

  add(session: PlaySession, owner: SessionOwner, client: string) {
    this.sessions.set(session.id, { session, owner, client });
  }

  /** Takes a game for a connection, evicting the one that had it, and stops its expiry. */
  claim(id: string, owner: SessionOwner): PlaySession | undefined {
    const entry = this.sessions.get(id);
    if (!entry) return undefined;
    if (entry.owner && entry.owner !== owner) entry.owner.evict();
    entry.owner = owner;
    clearTimeout(entry.expiry);
    entry.expiry = undefined;
    return entry.session;
  }

  /** Lets go of a game when its owner disconnects; a connection that was evicted has nothing to release. */
  release(session: PlaySession, owner: SessionOwner) {
    const entry = this.sessions.get(session.id);
    if (!entry || entry.owner !== owner) return;
    entry.owner = undefined;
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
