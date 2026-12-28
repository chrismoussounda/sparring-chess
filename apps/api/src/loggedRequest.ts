import type { FastifyRequest } from 'fastify';

/** Fastify's own line, without the query: it can carry a window key or a sign-in code. */
export const loggedRequest = (request: FastifyRequest) => ({
  method: request.method,
  url: request.url?.split('?')[0],
  host: request.host,
  remoteAddress: request.ip,
  remotePort: request.socket?.remotePort,
});
