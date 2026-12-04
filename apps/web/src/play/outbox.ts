import { offlineGameSchema, type OfflineGame, type OfflineGameResponse } from '@sparring/shared';
import { API_BASE } from '../api.js';
import { getDevice } from '../players/device.js';
import { readStorage, writeStorage } from '../storage.js';

export const OUTBOX_KEY = 'sparring.offlineGames';
const MAX_GAMES = 50;

function readOutbox(): OfflineGame[] {
  try {
    const parsed = offlineGameSchema.array().safeParse(JSON.parse(readStorage(OUTBOX_KEY) ?? '[]'));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();

function writeOutbox(games: OfflineGame[]) {
  writeStorage(OUTBOX_KEY, JSON.stringify(games));
  for (const listener of listeners) listener();
}

export function pendingOfflineGames(): number {
  return readOutbox().length;
}

export type OfflineGameStatus = 'queued' | 'added' | 'recorded' | 'refused';

const outcomes = new Map<string, Exclude<OfflineGameStatus, 'queued'>>();

/** Where a game finished offline in this tab stands; null once it is unknown here. */
export function offlineGameStatus(id: string): OfflineGameStatus | null {
  return readOutbox().some((g) => g.id === id) ? 'queued' : (outcomes.get(id) ?? null);
}

export function subscribeOutbox(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Keeps a finished offline game to send later; only a known player has somewhere to send it. */
export function queueOfflineGame(game: OfflineGame): boolean {
  if (!getDevice()) return false;
  const games = readOutbox().filter((g) => g.id !== game.id);
  writeOutbox([...games, game].slice(-MAX_GAMES));
  return true;
}

let flushing: Promise<number> | null = null;

/**
 * Sends the queued games, oldest first. A game the server answered, even with a refusal, leaves
 * the queue; a network failure, a server error, an unknown token or a rate limit keeps it for the
 * next try. Returns how many the server took.
 */
export function flushOutbox(fetcher: typeof fetch = fetch): Promise<number> {
  flushing ??= send(fetcher).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function send(fetcher: typeof fetch): Promise<number> {
  const token = getDevice()?.token;
  if (!token) return 0;
  let sent = 0;
  for (const game of readOutbox()) {
    let response: Response;
    try {
      response = await fetcher(`${API_BASE}/games/offline`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify(game),
      });
    } catch {
      break;
    }
    if (response.status >= 500 || RETRY_STATUSES.has(response.status)) break;
    outcomes.set(
      game.id,
      !response.ok ? 'refused' : (await wasAdded(response)) ? 'added' : 'recorded',
    );
    writeOutbox(readOutbox().filter((g) => g.id !== game.id));
    if (response.ok) sent++;
  }
  return sent;
}

const RETRY_STATUSES = new Set([401, 408, 429]);

async function wasAdded(response: Response): Promise<boolean> {
  try {
    return ((await response.json()) as Partial<OfflineGameResponse>).added === true;
  } catch {
    return false;
  }
}

/** Sends the queue now and again each time the browser comes back online. */
export function startOutbox(onSent?: () => void) {
  const flush = () =>
    void flushOutbox().then((sent) => {
      if (sent > 0) onSent?.();
    });
  flush();
  window.addEventListener('online', flush);
}
