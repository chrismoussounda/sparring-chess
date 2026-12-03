import type { PlayerRepo, PlayerRow } from '@sparring/db';
import { RateLimited } from '@sparring/import';
import {
  chessUsernameSchema,
  createPlayerSchema,
  updatePlayerSchema,
  type CreatePlayerResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { hashToken, newToken, toView } from './repo.js';

export interface PlayerJobs {
  sync(playerId: string): Promise<void>;
}

export interface PlayersDeps {
  repo: PlayerRepo;
  jobs: PlayerJobs;
  chesscomExists: (username: string) => Promise<boolean>;
}

function bearer(request: FastifyRequest): string | null {
  const match = request.headers.authorization?.match(/^Bearer\s+(\S+)$/);
  return match?.[1] ?? null;
}

export async function tokenPlayer(repo: Pick<PlayerRepo, 'tokenOwner'>, request: FastifyRequest) {
  const token = bearer(request);
  return token ? repo.tokenOwner(hashToken(token)) : null;
}

export async function canEdit(
  repo: Pick<PlayerRepo, 'tokenOwner'>,
  request: FastifyRequest,
  playerId: string,
) {
  return (await tokenPlayer(repo, request)) === playerId;
}

export const playersRoutes: FastifyPluginAsync<PlayersDeps> = async (app, deps) => {
  const { repo, jobs } = deps;

  async function load(request: FastifyRequest, reply: FastifyReply): Promise<PlayerRow | null> {
    const username = chessUsernameSchema.safeParse(
      (request.params as { username: string }).username,
    );
    const player = username.success ? await repo.findByUsername(username.data) : null;
    if (!player) await reply.code(404).send({ error: 'unknown player' });
    return player;
  }

  async function editable(request: FastifyRequest, reply: FastifyReply) {
    const player = await load(request, reply);
    if (!player) return null;
    if (!(await canEdit(repo, request, player.id))) {
      await reply.code(403).send({ error: 'this device cannot change this player' });
      return null;
    }
    return player;
  }

  app.post('/players', async (request, reply) => {
    const body = createPlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid username' });
    const { username } = body.data;

    const existing = await repo.findByUsername(username);
    if (existing) {
      const response: CreatePlayerResponse = {
        player: toView(
          existing,
          await repo.summary(existing.id),
          await canEdit(repo, request, existing.id),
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

    const player = await repo.create(username);
    const token = newToken();
    await repo.addToken(player.id, hashToken(token));
    await jobs.sync(player.id);
    const response: CreatePlayerResponse = {
      player: toView(player, await repo.summary(player.id), true),
      token,
    };
    return reply.code(201).send(response);
  });

  app.get('/players/:username', async (request, reply) => {
    const player = await load(request, reply);
    if (!player) return;
    return toView(player, await repo.summary(player.id), await canEdit(repo, request, player.id));
  });

  app.patch('/players/:username', async (request, reply) => {
    const body = updatePlayerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid username' });
    const player = await editable(request, reply);
    if (!player) return;
    await repo.setLichess(player.id, body.data.lichessUsername);
    await jobs.sync(player.id);
    const updated = (await repo.findByUsername(player.chesscomUsername))!;
    return toView(updated, await repo.summary(player.id), true);
  });

  app.post('/players/:username/sync', async (request, reply) => {
    const player = await editable(request, reply);
    if (!player) return;
    await jobs.sync(player.id);
    return reply.code(202).send({ queued: true });
  });

  app.delete('/players/:username', async (request, reply) => {
    const player = await editable(request, reply);
    if (!player) return;
    await repo.remove(player.id);
    return reply.code(204).send();
  });
};
