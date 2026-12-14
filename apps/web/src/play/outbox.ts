import {
  offlineGameSchema,
  type BadgeView,
  type OfflineGame,
  type OfflineGameResponse,
} from '@sparring/shared';
import { API_BASE } from '../api.js';
import {
  authHeaders,
  getDevice,
  parseDevice,
  subscribeDevice,
  type Device,
} from '../players/device.js';
import { readStorage, writeStorage } from '../storage.js';
import { onReturn } from '../onReturn.js';

export const OUTBOX_KEY = 'sparring.offlineGames';
const MAX_GAMES = 50;

/** A game waits with the player who played it: the device may switch players before it is sent. */
interface Queued {
  game: OfflineGame;
  player: Device | null;
}

function readOutbox(): Queued[] {
  let stored: unknown;
  try {
    stored = JSON.parse(readStorage(OUTBOX_KEY) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((item: unknown) => {
    const game = offlineGameSchema.safeParse(item);
    if (!game.success) return [];
    const player = (item as { player?: unknown }).player;
    return [{ game: game.data, player: player ? parseDevice(JSON.stringify(player)) : null }];
  });
}

const listeners = new Set<() => void>();

function writeOutbox(queue: Queued[]) {
  writeStorage(OUTBOX_KEY, JSON.stringify(queue.map(({ game, player }) => ({ ...game, player }))));
  for (const listener of listeners) listener();
}

// A game queued with a token must not leave it behind once the device forgets its player. One
// queued through the account holds no secret: it waits for the next sign-in.
subscribeDevice(() => {
  if (getDevice()) return;
  const queue = readOutbox();
  const kept = queue.filter(({ player }) => player && !player.token);
  if (kept.length < queue.length) writeOutbox(kept);
});

export function pendingOfflineGames(): number {
  return readOutbox().length;
}

export type OfflineGameStatus = 'queued' | 'added' | 'recorded' | 'refused';

const outcomes = new Map<string, Exclude<OfflineGameStatus, 'queued'>>();
const earned = new Map<string, BadgeView[]>();
const NO_BADGES: BadgeView[] = [];

/** Where a game finished offline in this tab stands; null once it is unknown here. */
export function offlineGameStatus(id: string): OfflineGameStatus | null {
  return readOutbox().some((q) => q.game.id === id) ? 'queued' : (outcomes.get(id) ?? null);
}

/** Badges a game sent from this tab earned; the same array each time, for useSyncExternalStore. */
export function offlineGameBadges(id: string): BadgeView[] {
  return earned.get(id) ?? NO_BADGES;
}

export function subscribeOutbox(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Keeps a finished offline game to send later; only a known player has somewhere to send it. */
export function queueOfflineGame(game: OfflineGame): boolean {
  const player = getDevice();
  if (!player) return false;
  const queue = readOutbox().filter((q) => q.game.id !== game.id);
  writeOutbox([...queue, { game, player }].slice(-MAX_GAMES));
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
  let sent = 0;
  for (const { game, player } of readOutbox()) {
    const device = player ?? getDevice();
    if (!device) continue;
    let response: Response;
    try {
      response = await fetcher(`${API_BASE}/games/offline`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders(device) },
        credentials: 'include',
        body: JSON.stringify(game),
      });
    } catch {
      break;
    }
    // An unknown player is this game's problem: the games of other players still go.
    if (response.status === 401) continue;
    if (response.status >= 500 || RETRY_STATUSES.has(response.status)) break;
    const answer = response.ok ? await answerOf(response) : null;
    outcomes.set(game.id, !answer ? 'refused' : answer.added ? 'added' : 'recorded');
    if (answer?.badges.length) earned.set(game.id, answer.badges);
    writeOutbox(readOutbox().filter((q) => q.game.id !== game.id));
    if (response.ok) sent++;
  }
  return sent;
}

const RETRY_STATUSES = new Set([408, 429]);

async function answerOf(response: Response): Promise<OfflineGameResponse> {
  try {
    const body = (await response.json()) as Partial<OfflineGameResponse>;
    return { added: body.added === true, badges: body.badges ?? [] };
  } catch {
    return { added: false, badges: [] };
  }
}

/** Sends the queue now and again each time the browser comes back online. */
export function startOutbox(onSent?: () => void) {
  const flush = () =>
    void flushOutbox().then((sent) => {
      if (sent > 0) onSent?.();
    });
  flush();
  onReturn(flush);
}
