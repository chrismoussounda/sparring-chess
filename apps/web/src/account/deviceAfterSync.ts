import type { OnlineConnectionView } from '@sparring/shared';
import type { Device } from '../players/device.js';

/** What this window already took from the syncs. */
export interface Followed {
  /** The newest rename applied. */
  at: string;
  /** The account whose first sync it saw complete. */
  accountId: string | null;
}

export const NOTHING_FOLLOWED: Followed = { at: '', accountId: null };

export function parseFollowed(raw: string | null): Followed {
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<Followed> | null;
    return typeof saved?.at === 'string'
      ? { at: saved.at, accountId: saved.accountId ?? null }
      : NOTHING_FOLLOWED;
  } catch {
    return NOTHING_FOLLOWED;
  }
}

/** Follows this window's player through the renames and merges of the syncs, each one once. */
export function deviceAfterSync(
  device: Device | null,
  { ready, accountId, players, sync: { renames } }: OnlineConnectionView,
  followed: Followed,
): { device: Device | null; merged: boolean; followed: Followed } {
  let next = device;
  // Those of one sync happened together: one player may take the handle another one left.
  const times = [...new Set(renames.map(({ at }) => at))].filter((at) => at > followed.at);
  for (const at of times) {
    const rename = renames.find((r) => r.at === at && r.from === next?.username);
    if (rename) next = { username: rename.to, token: null };
  }
  const merged = next !== device;
  const seen = { ...followed, at: times.at(-1) ?? followed.at };
  if (!ready || accountId === followed.accountId) return { device: next, merged, followed: seen };
  if (players[0] && !(next && players.includes(next.username))) {
    return {
      device: { username: players[0], token: null },
      merged: false,
      followed: { ...seen, accountId },
    };
  }
  return { device: next, merged, followed: { ...seen, accountId } };
}
