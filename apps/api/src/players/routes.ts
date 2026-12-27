import type { PlayerRepo, PlayerRow } from '@sparring/db';
import { RateLimited } from '@sparring/import';
import {
  playerHandleSchema,
  createPlayerSchema,
  handleFromName,
  LINK_SOURCES,
  linkPlayerSchema,
  syncPlayerSchema,
  updatePlayerSchema,
  type CreatePlayerResponse,
  type LinkPlayerResponse,
  type LinkRefused,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editorOf } from '../auth/editor.js';
import { newPlayerLimit } from '../rateLimit.js';
import { hashToken, newToken, toView } from './repo.js';

export interface PlayerJobs {
  /** With `older`, also imports games from before the oldest one imported. */
  sync(playerId: string, older?: boolean): Promise<void>;
  analyse(playerId: string): Promise<void>;
  skills?(playerId: string): Promise<void>;
}

export interface PlayersDeps {
  repo: PlayerRepo;
  jobs: PlayerJobs;
  chesscomExists: (username: string) => Promise<boolean>;
  lichessExists: (username: string) => Promise<boolean>;
}

export const playersRoutes: FastifyPluginAsync<PlayersDeps> = async (app, deps) => {
  const { repo, jobs } = deps;

  async function load(request: FastifyRequest, reply: FastifyReply): Promise<PlayerRow | null> {
    const handle = playerHandleSchema.safeParse((request.params as { handle: string }).handle);
    const player = handle.success ? await repo.findByHandle(handle.data) : null;
    if (!player) await reply.code(404).send({ error: 'unknown player' });
    return player;
  }

  async function editable(request: FastifyRequest, reply: FastifyReply) {
    const player = await load(request, reply);
    if (!player) return null;
    if (!(await editorOf(repo, request, player.id))) {
      await reply.code(403).send({ error: 'this device cannot change this player' });
      return null;
    }
    return player;
  }

  const rateLimit = newPlayerLimit(async (request) => {
    const body = createPlayerSchema.safeParse(request.body);
    if (!body.success) return null;
    if ('name' in body.data) return 'sparring';
    return (await repo.findByChesscom(body.data.username)) ? null : 'chesscom';
  });

  app.post('/players', { config: { rateLimit } }, async (request, reply) => {
    const body = createPlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid username' });
    if ('name' in body.data) return createSparring(body.data.name, reply);
    const { username } = body.data;

    const existing = await repo.findByChesscom(username);
    if (existing) {
      const response: CreatePlayerResponse = {
        player: toView(
          existing,
          await repo.summary(existing.id),
          !!(await editorOf(repo, request, existing.id)),
        ),
        token: null,
      };
      return response;
    }

    let exists: boolean;
    try {
      exists = await deps.chesscomExists(username);
    } catch (err) {
      request.log.warn({ err }, 'chess.com check failed');
      return reply
        .code(err instanceof RateLimited ? 429 : 502)
        .send({ error: 'chess.com is not answering' });
    }
    if (!exists) return reply.code(404).send({ error: 'no such chess.com player' });

    const player = await repo.createChesscom(username);
    await jobs.sync(player.id);
    return created(player, reply);
  });

  async function created(player: PlayerRow, reply: FastifyReply) {
    const token = newToken();
    await repo.addToken(player.id, hashToken(token));
    const response: CreatePlayerResponse = {
      player: toView(player, await repo.summary(player.id), true),
      token,
    };
    return reply.code(201).send(response);
  }

  // Two-letter suffixes run out for a common name, so later tries use longer ones.
  async function createSparring(name: string, reply: FastifyReply) {
    for (const length of [2, 2, 3, 4, 6]) {
      const player = await repo.createSparring(name, handleFromName(name, length));
      if (player) return created(player, reply);
    }
    return reply.code(503).send({ error: 'no free handle, try again' });
  }

  app.get('/players/:handle', async (request, reply) => {
    const player = await load(request, reply);
    if (!player) return;
    return toView(
      player,
      await repo.summary(player.id),
      !!(await editorOf(repo, request, player.id)),
    );
  });

  app.patch('/players/:handle', async (request, reply) => {
    const body = updatePlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid change' });
    const player = await editable(request, reply);
    if (!player) return;
    const { level, coachSupport, levelUp } = body.data;
    if (level) await repo.setLevel(player.id, level);
    if (levelUp === false) await repo.setLevelUp(player.id, false);
    if (coachSupport !== undefined) await repo.setCoachSupport(player.id, coachSupport);
    const updated = (await repo.findById(player.id))!;
    return toView(updated, await repo.summary(player.id), true);
  });

  async function linked(player: PlayerRow, merged: boolean) {
    const response: LinkPlayerResponse = {
      player: toView(player, await repo.summary(player.id), true),
      merged,
    };
    return response;
  }

  const refuse = (reply: FastifyReply, refused: LinkRefused) => reply.code(409).send(refused);

  app.post('/players/:handle/link', async (request, reply) => {
    const body = linkPlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid username' });
    const player = await editable(request, reply);
    if (!player) return;
    const { source, username } = body.data;
    const own = (p: PlayerRow) => (source === 'chesscom' ? p.chesscomUsername : p.lichessUsername);
    const others = (p: PlayerRow) =>
      source === 'chesscom' ? p.lichessUsername : p.chesscomUsername;
    if (own(player) === username) return linked(player, false);
    if (own(player)) return refuse(reply, { error: 'linked' });

    const other =
      source === 'chesscom'
        ? await repo.findByChesscom(username)
        : await repo.findByLichess(username, player.id);
    if (other) {
      if (others(player) && others(other) && others(player) !== others(other)) {
        return refuse(reply, { error: 'conflict' });
      }
      if (!(await editorOf(repo, request, other.id))) {
        return refuse(reply, { error: 'taken', handle: other.handle });
      }
      await repo.merge(player.id, other.id);
      await Promise.all([jobs.sync(other.id), jobs.analyse(other.id), jobs.skills?.(other.id)]);
      return linked((await repo.findById(other.id))!, true);
    }

    const [site, exists] =
      source === 'chesscom' ? ['chess.com', deps.chesscomExists] : ['Lichess', deps.lichessExists];
    try {
      if (!(await exists(username))) {
        return reply.code(404).send({ error: `no such ${site} player` });
      }
    } catch (err) {
      request.log.warn({ err }, `${site} check failed`);
      return reply
        .code(err instanceof RateLimited ? 429 : 502)
        .send({ error: `${site} is not answering` });
    }
    if (source === 'chesscom') await repo.setChesscom(player.id, username);
    else await repo.setLichess(player.id, username);
    await jobs.sync(player.id);
    return linked((await repo.findById(player.id))!, false);
  });

  app.delete('/players/:handle/link/:source', async (request, reply) => {
    const source = z.enum(LINK_SOURCES).safeParse((request.params as { source: string }).source);
    if (!source.success) return reply.code(404).send({ error: 'unknown site' });
    const player = await editable(request, reply);
    if (!player) return;
    // Its handle is the chess.com username: added again, that name could make no other player.
    if (source.data === 'chesscom' && player.origin === 'chesscom') {
      return reply.code(409).send({ error: 'named after this account' });
    }
    await repo.unlink(player.id, source.data);
    return toView((await repo.findById(player.id))!, await repo.summary(player.id), true);
  });

  app.post('/players/:handle/sync', async (request, reply) => {
    const body = syncPlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid sync' });
    const player = await editable(request, reply);
    if (!player) return;
    await jobs.sync(player.id, body.data?.older);
    return reply.code(202).send({ queued: true });
  });

  app.delete('/players/:handle', async (request, reply) => {
    const player = await editable(request, reply);
    if (!player) return;
    await repo.remove(player.id);
    return reply.code(204).send();
  });
};
