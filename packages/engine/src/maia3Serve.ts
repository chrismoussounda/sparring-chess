import { z } from 'zod';
import { OnnxMaia3 } from './maia3Onnx.js';
import { createMaia3Server } from './maia3Server.js';

const env = z
  .object({
    MAIA3_PORT: z.coerce.number().int().min(1).max(65535),
    MAIA3_MODEL_PATH: z.string().min(1).optional(),
    MAIA3_THREADS: z.coerce.number().int().min(1).default(1),
  })
  .parse(process.env);

const maia = await OnnxMaia3.load({ modelPath: env.MAIA3_MODEL_PATH, threads: env.MAIA3_THREADS });
const server = createMaia3Server(maia);
server.listen(env.MAIA3_PORT, '127.0.0.1', () => {
  console.log(`maia3 listening on 127.0.0.1:${env.MAIA3_PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    void maia.close().finally(() => process.exit(0));
  });
}
