import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { MAIA3_MAX_BATCH, Maia3Error, type Maia3Source } from './maia3.js';

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const LINGER_MS = 1000;

const rating = z.number().int().min(0).max(5000);
const request = z.object({
  positions: z
    .array(
      z.object({
        fen: z.string().optional(),
        moves: z.array(z.string()).max(1000).default([]),
        elo_self: rating,
        elo_oppo: rating,
        wdl_for: z.array(z.string()).max(256).default([]),
      }),
    )
    .min(1)
    .max(MAIA3_MAX_BATCH),
});

class BadRequest extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** The HTTP API of `services/maia3` (`GET /health`, `POST /policy`) in front of any Maia-3 source. */
export function createMaia3Server(source: Maia3Source): Server {
  return createServer((req, res) => {
    handle(source, req, res).catch((error: unknown) => {
      if (error instanceof BadRequest) return send(res, error.status, { detail: error.message });
      if (error instanceof Maia3Error && error.status === 422) {
        return send(res, 422, { detail: error.message });
      }
      send(res, 500, { detail: 'Internal Server Error' });
    });
  });
}

async function handle(source: Maia3Source, req: IncomingMessage, res: ServerResponse) {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/health') {
    const { model } = await source.health();
    return send(res, 200, { status: 'ok', model });
  }
  if (req.method === 'POST' && path === '/policy') {
    const parsed = request.safeParse(await readJson(req));
    if (!parsed.success) throw new BadRequest(z.prettifyError(parsed.error), 422);
    const [{ model }, positions] = await Promise.all([
      source.health(),
      source.policy(
        parsed.data.positions.map((p) => ({
          fen: p.fen,
          moves: p.moves,
          eloSelf: p.elo_self,
          eloOppo: p.elo_oppo,
          wdlFor: p.wdl_for,
        })),
      ),
    ]);
    return send(res, 200, { model, positions });
  }
  if (path === '/health' || path === '/policy') {
    return send(res, 405, { detail: 'Method Not Allowed' });
  }
  send(res, 404, { detail: 'Not Found' });
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) return void chunks.push(chunk);
      req.off('data', onData);
      chunks.length = 0;
      reject(new BadRequest('body too large', 413));
      // Closing at once with upload data unread resets the connection, which can drop the 413
      // before the client reads it: let Node drain the rest a moment, then cut the socket.
      setTimeout(() => req.socket.destroy(), LINGER_MS).unref();
    };
    req.on('data', onData);
    req.once('end', () => resolve(Buffer.concat(chunks)));
    req.once('error', reject);
  });
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new BadRequest('body is not JSON', 422);
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}
