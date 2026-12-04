import { offlineGameSchema, type OfflineGame } from '@sparring/shared';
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

export function isQueued(id: string): boolean {
  return readOutbox().some((g) => g.id === id);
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
 * the queue; a network failure or a server error keeps it for the next try. Returns how many
 * the server took.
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
    if (response.status >= 500) break;
    writeOutbox(readOutbox().filter((g) => g.id !== game.id));
    if (response.ok) sent++;
  }
  return sent;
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
