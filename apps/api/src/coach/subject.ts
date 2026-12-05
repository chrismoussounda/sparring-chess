import type { SessionAccount } from '../auth/sessions.js';

interface Request {
  ip: string;
  account?: SessionAccount | null;
}

/**
 * Who the coach's daily quota is counted for: the player when the request acts for one, so it
 * follows them across devices and networks; the address only for visitors.
 */
export function coachSubject(request: Request, playerId: string | null): string {
  if (playerId) return `player:${playerId}`;
  if (request.account) return `account:${request.account.id}`;
  return `ip:${request.ip}`;
}
