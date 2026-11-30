# Sparring

**Train with a partner that thinks out loud.** / _Un partenaire qui pense à voix haute._

Sparring is a free, open-source, bilingual (English / French) chess trainer. Type your chess.com username and it builds a training plan from your own games: an opponent that plays like a human at your level, an AI coach that explains positions in plain words, opening drills with spaced repetition, and puzzles made from your own mistakes.

> 🚧 Early development. Nothing is usable yet.

## Development

Requirements: Node 24 (see `.nvmrc`), pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env
pnpm services:up     # Postgres + Redis in Docker
pnpm db:migrate
pnpm dev             # web on http://localhost:5173, API on :3000, worker
```

| Command                        | What it does                                             |
| ------------------------------ | -------------------------------------------------------- |
| `pnpm dev`                     | Runs web, API and worker with hot reload                 |
| `pnpm test`                    | Unit and API tests (Vitest)                              |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript checks                               |
| `pnpm format`                  | Prettier                                                 |
| `pnpm db:generate`             | Creates a migration from schema changes in `packages/db` |
| `pnpm db:migrate`              | Applies migrations                                       |

## Repository layout

```
apps/web        React PWA (Vite, Tailwind, i18next)
apps/api        Fastify HTTP + WebSocket API
apps/worker     BullMQ background jobs
packages/shared Types and logic shared by browser and server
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
