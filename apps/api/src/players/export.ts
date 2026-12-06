import type { ExportRepo, PlayerRepo } from '@sparring/db';
import { chessUsernameSchema } from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { editorOf } from '../auth/editor.js';

export interface ExportDeps {
  repo: ExportRepo;
  players: PlayerRepo;
}

export const exportRoutes: FastifyPluginAsync<ExportDeps> = async (app, deps) => {
  const { repo, players } = deps;

  async function editable(request: FastifyRequest, reply: FastifyReply) {
    const username = chessUsernameSchema.safeParse(
      (request.params as { username: string }).username,
    );
    const player = username.success ? await players.findByUsername(username.data) : null;
    if (!player) {
      await reply.code(404).send({ error: 'unknown player' });
      return null;
    }
    if (!(await editorOf(players, request, player.id))) {
      await reply.code(403).send({ error: 'this device cannot export this player' });
      return null;
    }
    return player;
  }

  const attachment = (reply: FastifyReply, username: string, extension: string) => {
    const day = new Date().toISOString().slice(0, 10);
    return reply
      .header(
        'content-disposition',
        `attachment; filename="sparring-${username}-${day}.${extension}"`,
      )
      .header('cache-control', 'no-store');
  };

  app.get('/players/:username/export.pgn', async (request, reply) => {
    const player = await editable(request, reply);
    if (!player) return reply;
    const pgn = await repo.pgn(player.id);
    return attachment(reply, player.chesscomUsername, 'pgn')
      .type('application/x-chess-pgn; charset=utf-8')
      .send(pgn);
  });

  app.get('/players/:username/export.json', async (request, reply) => {
    const player = await editable(request, reply);
    if (!player) return reply;
    const data = await repo.json(player.id);
    return attachment(reply, player.chesscomUsername, 'json')
      .type('application/json; charset=utf-8')
      .send(JSON.stringify(data));
  });
};
