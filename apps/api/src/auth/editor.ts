import type { PlayerRepo } from '@sparring/db';
import { chessUsernameSchema } from '@sparring/shared';
import type { FastifyRequest } from 'fastify';
import { hashToken } from '../players/repo.js';
import type { SessionAccount } from './sessions.js';

/** Names the player when an account owns several; the chess.com username. */
export const PLAYER_HEADER = 'x-sparring-player';

type Request = Pick<FastifyRequest, 'headers'> & { account?: SessionAccount | null };
type Tokens = Pick<PlayerRepo, 'tokenOwner'>;

function bearer(request: Request): string | null {
  const match = request.headers.authorization?.match(/^Bearer\s+(\S+)$/);
  return match?.[1] ?? null;
}

async function accountPlayer(account: SessionAccount, request: Request) {
  const owned = await account.players();
  const header = request.headers[PLAYER_HEADER];
  const named = typeof header === 'string' ? chessUsernameSchema.safeParse(header) : null;
  if (named?.success) return owned.find((p) => p.chesscomUsername === named.data)?.id ?? null;
  return owned.length === 1 ? owned[0]!.id : null;
}

/**
 * The player this request may change: `playerId` when it may change that one, else the one it
 * acts for. An account edits the players it owns; a device token edits its player only while no
 * account owns it (`tokenOwner` checks that), so a guest who signs in before claiming keeps their
 * player. The play socket sends its token in a message.
 */
export async function editorOf(
  tokens: Tokens,
  request: Request,
  playerId?: string,
  token = bearer(request),
): Promise<string | null> {
  const account = request.account ?? null;
  if (playerId) {
    if (account && (await account.owns(playerId))) return playerId;
    return token && (await tokens.tokenOwner(hashToken(token))) === playerId ? playerId : null;
  }
  const named =
    account && request.headers[PLAYER_HEADER] ? await accountPlayer(account, request) : null;
  if (named) return named;
  const fromToken = token ? await tokens.tokenOwner(hashToken(token)) : null;
  if (fromToken) return fromToken;
  return account ? accountPlayer(account, request) : null;
}
