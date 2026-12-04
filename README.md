# Sparring

**Train with a partner that thinks out loud.** / _Un partenaire qui pense à voix haute._

Sparring is a free, open-source, bilingual (English / French) chess trainer. Type your chess.com username and it builds a training plan from your own games: an opponent that plays like a human at your level, an AI coach that explains positions in plain words, opening drills with spaced repetition, and puzzles made from your own mistakes.

> 🚧 Early development. You can already play against the engine with the coach, import your games and train on your mistakes; opening drills and human-like opponents come next.

## What works today

- **Play against Stockfish** from 400 to 2800, with or without a clock, as White, Black or a random colour, from the starting position or one of 17 openings. The server owns the game: clocks, takeback, draw offers, resignation, rematch, and resuming after a reload.
- **Evaluation bar and hints** computed in your browser by Stockfish (WebAssembly). The bar is off during a game unless you turn it on, and always shown once the game is over. Hints come in three levels: whether the position holds a tactic, which piece to look at, then the best move with an arrow. The number of hints used is shown after the game.
- **Coach**: every move is graded during the game, with accuracy and a count of mistakes at the end. The coach comments on your mistakes, every move or the engine's moves too, in English or French, and answers questions about the position (see [Coach](#coach)).
- **Your games, analysed**: type a chess.com username and its last 300 games are imported (Lichess games and PGN files too), then analysed one by one by Stockfish on the server. The player page shows the analysis progress, what to work on (the weaknesses that cost the most winning chances per game, mistakes by phase, your openings) and the list of games (see [Import and analysis](#import-and-analysis)).
- **Game review**: each analysed game opens on a board with graded moves, both accuracies, the evaluation bar and the key mistakes with the better move drawn as an arrow. The owner can ask the coach for three lessons from the game.
- **Puzzles from your mistakes**: each mistake comes back as a puzzle from the position before it, scheduled again sooner after a failure and later after each success, until it is fixed.
- **Sounds** for moves, captures, checks, castling, promotions, low time, wins, losses and draws, right and wrong answers and a finished daily plan, in four sets with a volume slider, plus vibrations with their own switch.
- **Board themes and piece sets**: five board colours and six piece sets, remembered on the device.
- **Installable app (PWA)**: add Sparring to your home screen; the board and the browser engine keep working offline.

## Development

Requirements: Node 24 (see `.nvmrc`), pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env
pnpm services:up      # Postgres, Redis and the Maia-3 service in Docker
pnpm db:migrate
pnpm engines:download # Stockfish 18 for the server, into .engines/
pnpm syzygy:download  # optional: Syzygy 3-4-5 endgame tablebases (~940 MB)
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
| `pnpm syzygy:download`         | Downloads the Syzygy 3-4-5 tablebases into `.engines/`   |

### Engines

Sparring runs Stockfish in two places. The API plays its moves and the worker analyses imported games with native Stockfish 18 (`STOCKFISH_PATH` in `.env`). Both use the Syzygy 3-4-5 tablebases when `SYZYGY_PATH` holds them, except for the opponent's own moves: a weak opponent should still be able to spoil a won endgame. The browser runs Stockfish 19 compiled to WebAssembly (`stockfish` npm package) for the evaluation bar and hints; Vite serves its files under `/stockfish/` in development and copies them into the build.

The multi-threaded engine needs `SharedArrayBuffer`, which browsers only allow on cross-origin isolated pages. The dev and preview servers already send the two headers below; **any production server must send them too** on every page and asset, or the app falls back to the slower single-threaded engine:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

`pnpm build` then `pnpm --filter @sparring/web exec vite preview` serves the production build with these headers and the service worker, which is the way to test the PWA and offline mode locally.

### Human-like opponent (Maia-3)

[Maia-3](https://github.com/CSSLab/maia3) predicts the move a human of a given rating plays. It runs as a small Python service (`services/maia3`, FastAPI, CPU) on port 8100 in development; `POST /policy` takes a batch of up to 64 positions, each with its move history and both ratings on the Lichess scale, and returns every legal move's probability, the win/draw/loss chances and, for the moves asked, the chances after them. The image ships the 5M model; `MAIA3_MODEL` picks `maia3-23m` or `maia3-79m` instead (downloaded on first start into the `maia3models` volume) and `MAIA3_THREADS` sets the CPU threads (1 is the fastest for one position, 2 for batches). Its tests run inside the container: `docker compose -f infra/docker-compose.dev.yml exec maia3 python -m pytest tests`. `packages/engine` holds the TypeScript client; set `MAIA3_URL=http://localhost:8100` to run its live test.

### Coach

During a game the server grades every move (best, good, inaccuracy, mistake, blunder, missed win, brilliant) from Stockfish lines, using Lichess's winning-chance thresholds, and shows the accuracy after the game. The coach then comments on the moves the player chose in the settings (off, mistakes only, every move, or out loud on the engine's moves too) and answers questions on `/play` and `/board`.

Each comment comes from the cheapest source that can say it: a fixed sentence for plain cases (the best move, a missed or allowed mate, a hanging piece), then a Redis cache keyed by position, then a language model. The model only gets facts computed by the server (engine lines, tactical motifs ported from the [Lichess puzzler](https://github.com/ornicar/lichess-puzzler), hanging pieces). If it names a move that is not in those lines, it is asked once more, and moves still invented are removed. Without a model, or once the daily budget is spent, comments are built from the same facts and questions get the engine's best line, so the coach runs with no API key at all.

The model is set in `.env`:

| Variable                    | Default                               | What it does                                                         |
| --------------------------- | ------------------------------------- | -------------------------------------------------------------------- |
| `COACH_PROVIDER`            | `anthropic`                           | `anthropic`, or `openai-compatible` for any Chat Completions server  |
| `COACH_API_KEY`             | none (`ANTHROPIC_API_KEY` also works) | Key for the provider; leave empty to run without a model             |
| `COACH_BASE_URL`            | provider default                      | Server URL for `openai-compatible` (OpenRouter, Groq, Ollama, …)     |
| `COACH_MODEL_FAST`          | `claude-haiku-5-5`                    | Model for move comments; required for `openai-compatible`            |
| `COACH_MODEL_DEEP`          | `claude-sonnet-5-5`                   | Model for answers and game lessons; required for `openai-compatible` |
| `COACH_MESSAGES_PER_PLAYER` | `20`                                  | Model messages per player per day                                    |
| `COACH_DAILY_TOKEN_CAP`     | `2000000`                             | Tokens per day for the whole server                                  |
| `COACH_SUMMARIES_PER_DAY`   | `1`                                   | Game lessons written by the model per player per day                 |
| `COACH_ANALYSIS_DEPTH`      | `14`                                  | Stockfish depth used to grade moves                                  |

To run the coach on a local model with [Ollama](https://ollama.com), no key needed:

```sh
COACH_PROVIDER=openai-compatible
COACH_BASE_URL=http://localhost:11434/v1
COACH_MODEL_FAST=qwen3:8b
COACH_MODEL_DEEP=qwen3:8b
```

### Import and analysis

A player starts from a chess.com username: no account, the device keeps a token that lets it sync, upload PGN files and train. The worker imports the newest games from chess.com (and Lichess when a Lichess username is set), syncs active players every night at 03:00 UTC, and analyses each game with Stockfish, one game at a time per player. Every move is graded like in a live game, the player's mistakes are saved with their tactical motifs, phase and pawn structure, and the weakness profile is rebuilt as games finish. Positions already analysed are cached in Postgres.

| Variable            | Default                    | What it does                                             |
| ------------------- | -------------------------- | -------------------------------------------------------- |
| `IMPORT_MAX_GAMES`  | `300`                      | Newest games imported per player                         |
| `SYNC_ACTIVE_DAYS`  | `30`                       | Players seen within this many days are synced each night |
| `ENGINE_POOL_BATCH` | `2`                        | Stockfish processes the worker uses for analysis         |
| `ANALYSIS_DEPTH`    | `18`                       | Stockfish depth for imported games                       |
| `STOCKFISH_PATH`    | `../../.engines/stockfish` | Native engine, shared with the API                       |

A game takes about 30 to 70 seconds at depth 18 with two to four engines, so a first import of 300 games takes a few hours; the player page fills in as it goes.

### Lichess puzzles

The worker loads the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0) when the table is empty, then again on the 2nd of each month. It streams the 300 MB download and keeps only the well-liked puzzles (popularity ≥ 80, at least 500 plays): about 2.8 million of 6.2 million, 1 to 2 GB in Postgres. Run `pnpm puzzles:import` to load them now; it takes a few minutes. Database dumps can skip the table (`pg_dump --exclude-table-data=lichess_puzzles`) and load it again with this command.

| Variable        | Default                   | What it does                                    |
| --------------- | ------------------------- | ----------------------------------------------- |
| `PUZZLES_LIMIT` | none                      | Loads only this many puzzles, for a quick setup |
| `PUZZLES_URL`   | the Lichess download link | Where to download `lichess_db_puzzle.csv.zst`   |

### Scouting a player

The worker's `scout` queue studies a chess.com or Lichess player before a rematch: their last 12 months of games (at most 300), their opening tree, and by depth either only what the site gives (quick), a depth-10 engine pass on their last 30 games (standard), or a full analysis of their last 50 (deep, after every player's own games). Run `pnpm scout <chesscom|lichess> <username> [quick|standard|deep]` with the worker running; a scout older than 7 days is fetched again. When the games are in, the worker measures the player's style (captures and checks, trades, castling, clock use per phase, time trouble, and with the engine their blunders and where they lose) and stores a prep report: their main openings and answers, their weakest and strongest openings, and the habits worth preparing for.

## Repository layout

```
apps/web        React PWA (Vite, Tailwind, i18next)
apps/api        Fastify HTTP + WebSocket API
apps/worker     BullMQ background jobs
packages/shared Types and logic shared by browser and server
packages/engine Native Stockfish process pool (UCI)
packages/import chess.com and Lichess clients (Node)
packages/tactics Attacks, pins and tactical motifs (port of the Lichess puzzler tagger)
packages/coach  Move reports, comment templates and language model providers
packages/db     Drizzle schema and migrations
services/maia3  Maia-3 human move service (Python)
infra/          Docker Compose and deployment files
```

## Credits

| Asset                                       | Author                                                            | License           |
| ------------------------------------------- | ----------------------------------------------------------------- | ----------------- |
| Stockfish 19 WASM (`stockfish` npm package) | The Stockfish developers, Nathan Rugg                             | GPL-3.0           |
| Maia-3 models                               | [CSSLab](https://github.com/CSSLab/maia3)                         | AGPL-3.0          |
| Sounds (`apps/web/public/sound`)            | [Enigmahack](https://github.com/Enigmahack), via Lichess          | AGPL-3.0-or-later |
| Board images (`apps/web/public/board`)      | The lila authors and [pirouetti](https://lichess.org/@/pirouetti) | AGPL-3.0-or-later |
| cburnett pieces                             | [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) | GPL-2.0-or-later  |
| merida pieces                               | Armando Hernandez Marroquin                                       | GPL-2.0-or-later  |
| chessnut pieces                             | [Alexis Luengas](https://github.com/LexLuengas/chessnut-pieces)   | Apache-2.0        |
| fantasy pieces                              | [Maurizio Monge](https://github.com/maurimo/chess-art)            | MIT               |
| pixel pieces                                | therealqtpi                                                       | AGPL-3.0-or-later |
| mpchess pieces                              | [Maxime Chupin](https://github.com/chupinmaxime)                  | GPL-3.0-or-later  |

Piece sets, board images and sounds come from the [Lichess repository](https://github.com/lichess-org/lila/blob/master/COPYING.md).

## License

[AGPL-3.0-or-later](./LICENSE). Sparring builds on open-source chess work, notably [Lichess](https://github.com/lichess-org) and [Stockfish](https://stockfishchess.org/).
