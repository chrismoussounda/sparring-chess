# Sparring

**Train with a partner that thinks out loud.** / _Un partenaire qui pense à voix haute._

Sparring is a free, open-source, bilingual (English / French) chess trainer. Type your chess.com username and it builds a training plan from your own games: an opponent that plays like a human at your level, an AI coach that explains positions in plain words, opening drills with spaced repetition, and puzzles made from your own mistakes.

> 🚧 Early development. You can already play against the engine; the coach, game import and training come next.

## What works today

- **Play against Stockfish** from 400 to 2800, with or without a clock, as White, Black or a random colour, from the starting position or one of 17 openings. The server owns the game: clocks, takeback, draw offers, resignation, rematch, and resuming after a reload.
- **Evaluation bar and hints** computed in your browser by Stockfish (WebAssembly). The bar is off during a game unless you turn it on, and always shown once the game is over. Hints come in three levels: whether the position holds a tactic, which piece to look at, then the best move with an arrow. The number of hints used is shown after the game.
- **Sounds** for moves, captures, the start and end of a game and low time, with a mute switch.
- **Board themes and piece sets**: five board colours and six piece sets, remembered on the device.
- **Installable app (PWA)**: add Sparring to your home screen; the board and the browser engine keep working offline.

## Development

Requirements: Node 24 (see `.nvmrc`), pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env
pnpm services:up      # Postgres + Redis in Docker
pnpm db:migrate
pnpm engines:download # Stockfish 18 for the server, into .engines/
pnpm dev              # web on http://localhost:5173, API on :3000, worker
```

| Command                        | What it does                                             |
| ------------------------------ | -------------------------------------------------------- |
| `pnpm dev`                     | Runs web, API and worker with hot reload                 |
| `pnpm test`                    | Unit and API tests (Vitest)                              |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript checks                               |
| `pnpm format`                  | Prettier                                                 |
| `pnpm db:generate`             | Creates a migration from schema changes in `packages/db` |
| `pnpm db:migrate`              | Applies migrations                                       |
| `pnpm engines:download`        | Downloads the Stockfish binary used by the API           |

### Engines

Sparring runs Stockfish in two places. The API plays its moves with native Stockfish 18 (`STOCKFISH_PATH` in `.env`). The browser runs Stockfish 19 compiled to WebAssembly (`stockfish` npm package) for the evaluation bar and hints; Vite serves its files under `/stockfish/` in development and copies them into the build.

The multi-threaded engine needs `SharedArrayBuffer`, which browsers only allow on cross-origin isolated pages. The dev and preview servers already send the two headers below; **any production server must send them too** on every page and asset, or the app falls back to the slower single-threaded engine:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`pnpm build` then `pnpm --filter @sparring/web exec vite preview` serves the production build with these headers and the service worker, which is the way to test the PWA and offline mode locally.

## Repository layout

```
apps/web        React PWA (Vite, Tailwind, i18next)
apps/api        Fastify HTTP + WebSocket API
apps/worker     BullMQ background jobs
packages/shared Types and logic shared by browser and server
packages/engine Native Stockfish process pool (UCI)
packages/db     Drizzle schema and migrations
infra/          Docker Compose and deployment files
```

## Credits

| Asset                                       | Author                                                            | License           |
| ------------------------------------------- | ----------------------------------------------------------------- | ----------------- |
| Stockfish 19 WASM (`stockfish` npm package) | The Stockfish developers, Nathan Rugg                             | GPL-3.0           |
| Sounds (`apps/web/public/sound`)            | [Lichess](https://github.com/lichess-org/lila)                    | AGPL-3.0-or-later |
| cburnett pieces                             | [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) | GPL-2.0-or-later  |
| merida pieces                               | Armando Hernandez Marroquin                                       | GPL-2.0-or-later  |
| chessnut pieces                             | [Alexis Luengas](https://github.com/LexLuengas/chessnut-pieces)   | Apache-2.0        |
| fantasy pieces                              | [Maurizio Monge](https://github.com/maurimo/chess-art)            | MIT               |
| pixel pieces                                | therealqtpi                                                       | AGPL-3.0-or-later |
| mpchess pieces                              | [Maxime Chupin](https://github.com/chupinmaxime)                  | GPL-3.0-or-later  |

Piece sets and sounds come from the [Lichess repository](https://github.com/lichess-org/lila/blob/master/COPYING.md).

## License

[AGPL-3.0-or-later](./LICENSE). Sparring builds on open-source chess work, notably [Lichess](https://github.com/lichess-org) and [Stockfish](https://stockfishchess.org/).
