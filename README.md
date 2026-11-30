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

## License

[AGPL-3.0-or-later](./LICENSE). Sparring builds on open-source chess work, notably [Lichess](https://github.com/lichess-org) and [Stockfish](https://stockfishchess.org/).
