import { Writable } from 'node:stream';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { loggedRequest } from './loggedRequest.js';

it('keeps a key given in the address out of the log', async () => {
  let log = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      log += String(chunk);
      done();
    },
  });
  const app = Fastify({ logger: { stream, serializers: { req: loggedRequest } } });
  app.get('/online/enter', async () => 'ok');
  await app.inject('/online/enter?key=secret');
  expect(log).toContain('"/online/enter"');
  expect(log).not.toContain('secret');
});
