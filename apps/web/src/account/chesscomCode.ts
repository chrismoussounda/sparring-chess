import type { ChesscomCode } from '@sparring/shared';
import { readStorage, removeStorage, writeStorage } from '../storage.js';

export interface PendingCode {
  username: string;
  view: ChesscomCode;
}

const STORAGE_KEY = 'sparring.chesscomCode';

export function parseCode(raw: string | null, now = Date.now()): PendingCode | null {
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<PendingCode> | null;
    const { username, view } = saved ?? {};
    if (typeof username !== 'string' || typeof view?.code !== 'string') return null;
    return Date.parse(view.expiresAt) > now ? { username, view } : null;
  } catch {
    return null;
  }
}

/** The code the player was putting in their profile when they left the page. */
export const savedCode = () => parseCode(readStorage(STORAGE_KEY));
export const saveCode = (code: PendingCode) => writeStorage(STORAGE_KEY, JSON.stringify(code));
export const forgetCode = () => removeStorage(STORAGE_KEY);
