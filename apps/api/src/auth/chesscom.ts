import { randomInt } from 'node:crypto';
import type { AccountRepo, PlayerRepo } from '@sparring/db';
import { RateLimited } from '@sparring/import';
import { chessUsernameSchema, playerHandleSchema, type ChesscomCode } from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { hashToken } from '../players/repo.js';
import { bearer, editorOf } from './editor.js';

export interface ChesscomClaimDeps {
  accounts: Pick<
    AccountRepo,
    'setVerificationCode' | 'verificationCode' | 'claimPlayer' | 'releasePlayer' | 'owns'
  >;
  players: Pick<PlayerRepo, 'findByHandle' | 'findByChesscom' | 'tokenOwner'>;
  /** The profile's Location field; undefined when chess.com has no such player. */
  location: (username: string) => Promise<string | null | undefined>;
  now?: () => Date;
}

export const CODE_TTL_MS = 3_600_000;
// No 0/O or 1/I, which people misread when they copy the code by hand.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newVerificationCode(): string {
  let code = 'sparring-';
  for (let i = 0; i < 4; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export const chesscomClaimRoutes: FastifyPluginAsync<ChesscomClaimDeps> = async (app, deps) => {
  const { accounts, players } = deps;
  const now = deps.now ?? (() => new Date());

  // The code and its check name the chess.com username: a Sparring player that linked chess.com
  // keeps its own handle.
  async function target(request: FastifyRequest, reply: FastifyReply, by: 'handle' | 'chesscom') {
    const accountId = request.account?.id;
    if (!accountId) {
      await reply.code(401).send({ error: 'not signed in' });
      return null;
    }
    const param = (request.params as { handle: string }).handle;
    let player = null;
    if (by === 'handle') {
      const handle = playerHandleSchema.safeParse(param);
      if (handle.success) player = await players.findByHandle(handle.data);
    } else {
      const username = chessUsernameSchema.safeParse(param);
      if (username.success) player = await players.findByChesscom(username.data);
    }
    if (!player) {
      await reply.code(404).send({ error: 'unknown player' });
      return null;
    }
    return { accountId, player, owned: await accounts.owns(accountId, player.id) };
  }

  // Asking again keeps the live code, which may already be in the profile, and extends it.
  app.post('/account/players/:handle/code', async (request, reply) => {
    const found = await target(request, reply, 'chesscom');
    if (!found) return;
    const { accountId, player, owned } = found;
    if (owned) return reply.code(409).send({ error: 'this account already owns the player' });
    const code = (await accounts.verificationCode(player.id, accountId)) ?? newVerificationCode();
    const expiresAt = new Date(now().getTime() + CODE_TTL_MS);
    await accounts.setVerificationCode(player.id, accountId, code, expiresAt);
    const response: ChesscomCode = { code, expiresAt: expiresAt.toISOString() };
    return reply.code(201).send(response);
  });

  // Whoever controls the chess.com profile owns the username, so a match also takes it from
  // another account.
  app.post('/account/players/:handle/verify', async (request, reply) => {
    const found = await target(request, reply, 'chesscom');
    if (!found) return;
    const { accountId, player, owned } = found;
    if (owned) return reply.code(204).send();
    const code = await accounts.verificationCode(player.id, accountId);
    if (!code) return reply.code(410).send({ error: 'no live code: ask for a new one' });

    let location: string | null | undefined;
    try {
      location = await deps.location(player.chesscomUsername!);
    } catch (err) {
      request.log.warn({ err }, 'chess.com location check failed');
      return reply
        .code(err instanceof RateLimited ? 429 : 502)
        .send({ error: 'chess.com is not answering' });
    }
    if (location === undefined) return reply.code(404).send({ error: 'no such chess.com player' });
    if (!location?.toUpperCase().includes(code.toUpperCase())) {
      // chess.com serves its profiles from a cache, so a fresh edit can take a few minutes.
      return reply.code(409).send({ error: 'the code is not in the chess.com Location yet' });
    }
    const token = bearer(request);
    const own = token && (await players.tokenOwner(hashToken(token))) === player.id;
    await accounts.claimPlayer(accountId, player.id, {
      keepTokenHash: own ? hashToken(token) : null,
    });
    return reply.code(204).send();
  });

  app.post('/account/players/:handle/claim', async (request, reply) => {
    const found = await target(request, reply, 'handle');
    if (!found) return;
    const { accountId, player, owned } = found;
    if (owned) return reply.code(204).send();
    const device = await editorOf(players, { headers: request.headers, account: null }, player.id);
    if (!device) return reply.code(403).send({ error: 'this device cannot claim this player' });
    await accounts.claimPlayer(accountId, player.id);
    return reply.code(204).send();
  });

  // Like deleting the account, it keeps the player's data and gives it back to its devices.
  app.delete('/account/players/:handle', async (request, reply) => {
    const found = await target(request, reply, 'handle');
    if (!found) return;
    if (!(await accounts.releasePlayer(found.accountId, found.player.id))) {
      return reply.code(404).send({ error: 'not a player of this account' });
    }
    return reply.code(204).send();
  });
};
