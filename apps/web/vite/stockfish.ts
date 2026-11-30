import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

export const STOCKFISH_FILES = [
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
] as const;

const binDir = join(
  dirname(createRequire(import.meta.url).resolve('stockfish/package.json')),
  'bin',
);

/** Serves the Stockfish worker and WASM files from the npm package at /stockfish/. */
export function stockfish(): Plugin {
  return {
    name: 'sparring:stockfish',
    configureServer(server) {
      server.middlewares.use('/stockfish', (req, res, next) => {
        const name = req.url?.split(/[?#]/)[0]?.replace(/^\//, '');
        if (!STOCKFISH_FILES.includes(name as (typeof STOCKFISH_FILES)[number])) return next();
        for (const [header, value] of Object.entries(server.config.server.headers ?? {})) {
          res.setHeader(header, value as string);
        }
        res.setHeader(
          'Content-Type',
          name?.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        );
        createReadStream(join(binDir, name!)).pipe(res);
      });
    },
    async generateBundle() {
      for (const name of STOCKFISH_FILES) {
        this.emitFile({
          type: 'asset',
          fileName: `stockfish/${name}`,
          source: await readFile(join(binDir, name)),
        });
      }
    },
  };
}
