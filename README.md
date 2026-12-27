<img src="apps/web/public/favicon.svg" alt="" width="96" />

# Sparring

**Train with a partner that thinks out loud.** / _Un partenaire qui pense à voix haute._

Sparring is a free, open-source, bilingual (English / French) chess trainer. Type your chess.com username and it builds a training plan from your own games: an opponent that plays like a human at your level, an AI coach that explains positions in plain words, opening drills with spaced repetition, and puzzles made from your own mistakes.

You can use it without an account: the username is enough. An optional account keeps your players and training safe across devices.

## What works today

- **Play a human-like opponent** from 400 to 2800 (Maia-3 picks the moves a human would play when its service runs, Stockfish otherwise), with or without a clock, as White, Black or a random colour, from the starting position or one of 17 openings. The server owns the game: clocks, takeback, draw offers, resignation, rematch, and resuming after a reload.
- **Evaluation bar and hints** computed in your browser by Stockfish (WebAssembly). The bar is off during a game unless you turn it on, and always shown once the game is over. Hints come in three levels: whether the position holds a tactic, which piece to look at, then the best move with an arrow. The number of hints used is shown after the game.
- **Coach**: every move is graded during the game, with accuracy and a count of mistakes at the end. The coach comments on your mistakes, every move or the engine's moves too, in English or French, and answers questions about the position (see [Coach](#coach)).
- **Your games, analysed**: type a chess.com username and its last 300 games are imported (Lichess games and PGN files too), then analysed one by one by Stockfish on the server. The player page shows the analysis progress, what to work on (the weaknesses that cost the most winning chances per game, mistakes by phase, your openings) and the list of games (see [Import and analysis](#import-and-analysis)).
- **Game review**: each analysed game opens on a board with graded moves, both accuracies, the evaluation bar and the key mistakes with the better move drawn as an arrow. The owner can ask the coach for three lessons from the game.
- **Puzzles from your mistakes**: each mistake comes back as a puzzle from the position before it, scheduled again sooner after a failure and later after each success, until it is fixed.
- **Your openings**: a repertoire built from the moves you actually play, checked against the Lichess opening explorer, drilled with spaced repetition, with the traps to know in each line.
- **Endgames**: the key endgames against a defender that never errs (Syzygy tablebases, local or the Lichess tablebase), plus the endgame positions where your own move threw away a win or a draw.
- **Daily plan and streaks**: every day a short plan built from what you need most (drills, puzzles, endgames, a game that brings back one of your mistakes, the review of your last game), with goals and a progress page.
- **Scouting**: read an opponent's recent chess.com or Lichess games before you meet them (openings, habits, clock use), then play a bot that plays like them.
- **Voice**: the coach reads its comments aloud, and you can say your moves (on the device when the browser can, online otherwise), hands-free or blindfold.
- **Accounts (optional)**: email and password, or sign in with Google or Lichess. An account proves a chess.com username with a code in the profile's location field and brings its players to every device.
- **Your own AI key**: an account can save its own key for any OpenAI-compatible provider (base URL, key, model; the key stored encrypted) to use the coach without the shared daily limit.
- **Privacy**: a [privacy page](#privacy) says what is kept, and any player's data can be deleted from it.
- **Sounds** for moves, captures, checks, castling, promotions, low time, wins, losses and draws, right and wrong answers and a finished daily plan, in four sets with a volume slider, plus vibrations with their own switch.
- **Board themes and piece sets**: five board colours and six piece sets, remembered on the device.
- **Installable app (PWA)**: add Sparring to your home screen; the board and the browser engine keep working offline.

## Development

Requirements: Node 24 (see `.nvmrc`), pnpm 10, Docker.

```sh
pnpm install
cp .env.example .env
pnpm services:up      # Postgres and the Maia-3 service in Docker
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

Each comment comes from the cheapest source that can say it: a fixed sentence for plain cases (the best move, a missed or allowed mate, a hanging piece), then a cache keyed by position, then a language model. The model only gets facts computed by the server (engine lines, tactical motifs ported from the [Lichess puzzler](https://github.com/ornicar/lichess-puzzler), hanging pieces). If it names a move that is not in those lines, it is asked once more, and moves still invented are removed. Without a model, or once the daily budget is spent, comments are built from the same facts and questions get the engine's best line, so the coach runs with no API key at all.

The model is set in `.env`:

| Variable                        | Default                               | What it does                                                         |
| ------------------------------- | ------------------------------------- | -------------------------------------------------------------------- |
| `COACH_PROVIDER`                | `anthropic`                           | `anthropic`, or `openai-compatible` for any Chat Completions server  |
| `COACH_API_KEY`                 | none (`ANTHROPIC_API_KEY` also works) | Key for the provider; leave empty to run without a model             |
| `COACH_BASE_URL`                | provider default                      | Server URL for `openai-compatible` (OpenRouter, Groq, Ollama, …)     |
| `COACH_MODEL_FAST`              | `claude-haiku-5-5`                    | Model for move comments; required for `openai-compatible`            |
| `COACH_MODEL_DEEP`              | `claude-sonnet-5-5`                   | Model for answers and game lessons; required for `openai-compatible` |
| `COACH_MESSAGES_PER_PLAYER`     | `20`                                  | Model messages per player per day                                    |
| `COACH_PROXY_CALLS_PER_ACCOUNT` | `60`                                  | Model calls per account per day from apps without their own key      |
| `COACH_DAILY_TOKEN_CAP`         | `2000000`                             | Tokens per day for the whole server                                  |
| `COACH_SUMMARIES_PER_DAY`       | `1`                                   | Game lessons written by the model per player per day                 |
| `COACH_THREES_PER_DAY`          | `3`                                   | "Three things" after a game written by the model per player per day  |
| `COACH_ANALYSIS_DEPTH`          | `14`                                  | Stockfish depth used to grade moves                                  |

To run the coach on a local model with [Ollama](https://ollama.com), no key needed:

```sh
COACH_PROVIDER=openai-compatible
COACH_BASE_URL=http://localhost:11434/v1
COACH_MODEL_FAST=qwen3:8b
COACH_MODEL_DEEP=qwen3:8b
```

The coach is read aloud by the device's own voice. With a [Google Cloud Text-to-Speech](https://cloud.google.com/text-to-speech) key, signed-in players can choose a natural voice (Chirp 3 HD) instead; the device's voice takes over whenever it cannot answer. Google gives 1 million characters a month and bills the next ones, so the server counts them and stops before. The count is per database: servers that share a key must share the limit between them.

| Variable                       | Default                                  | What it does                                          |
| ------------------------------ | ---------------------------------------- | ----------------------------------------------------- |
| `VOICE_GOOGLE_API_KEY`         | none                                     | API key restricted to the Cloud Text-to-Speech API    |
| `VOICE_GOOGLE_URL`             | `https://eu-texttospeech.googleapis.com` | Google endpoint; the default keeps the text in Europe |
| `VOICE_CHARACTERS_PER_MONTH`   | `900000`                                 | Characters per month for the whole server             |
| `VOICE_CHARACTERS_PER_ACCOUNT` | `10000`                                  | Characters per account per day                        |

### Accounts

Accounts are optional. They use an `httpOnly` session cookie kept in Postgres, verification and password-reset mails, and Google or Lichess sign-in. Requests are rate limited per address, and the coach's daily quota is counted per player.

| Variable                                    | Default                         | What it does                                                                                                                                                           |
| ------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                            | none (required in production)   | Signs the session cookie; 32 characters or more                                                                                                                        |
| `SMTP_URL`                                  | none                            | Mail server; without it the mails are written to the API log                                                                                                           |
| `MAIL_FROM`                                 | `Sparring <no-reply@localhost>` | Sender of the mails                                                                                                                                                    |
| `API_PUBLIC_URL`                            | `WEB_ORIGIN/api`                | Where the browser reaches the API, for the sign-in callbacks                                                                                                           |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | none                            | Google OAuth web client, redirect URI `API_PUBLIC_URL/account/google/callback`                                                                                         |
| `LICHESS_CLIENT_ID`                         | `sparring`                      | Shown on the Lichess consent page; Lichess needs no registration                                                                                                       |
| `BYOK_ENCRYPTION_KEY`                       | none                            | 64 hex characters; lets accounts save their own AI key. Keep it: changing it makes saved keys unreadable                                                               |
| `TRUST_PROXY`                               | none (required in production)   | Who may set `X-Forwarded-For` and `X-Forwarded-Proto` behind a reverse proxy (addresses such as `loopback`, not a hop count); `false` when the API serves HTTPS itself |

### Import and analysis

A player starts from a chess.com username, with no account needed: the device keeps a token that lets it sync, upload PGN files and train. A signed-in account that has proved the username acts for its player on any device. The worker imports the newest games from chess.com (and Lichess when a Lichess username is set), syncs active players every night at 03:00 UTC, and analyses each game with Stockfish, one game at a time per player. Every move is graded like in a live game, the player's mistakes are saved with their tactical motifs, phase and pawn structure, and the weakness profile is rebuilt as games finish. Positions already analysed are cached in Postgres.

| Variable            | Default                    | What it does                                             |
| ------------------- | -------------------------- | -------------------------------------------------------- |
| `IMPORT_MAX_GAMES`  | `300`                      | Newest games imported per player                         |
| `SYNC_ACTIVE_DAYS`  | `30`                       | Players seen within this many days are synced each night |
| `ENGINE_POOL_BATCH` | `2`                        | Stockfish processes the worker uses for analysis         |
| `ANALYSIS_DEPTH`    | `14`                       | Stockfish depth for imported games                       |
| `STOCKFISH_PATH`    | `../../.engines/stockfish` | Native engine, shared with the API                       |

A game takes about 30 seconds at depth 14 on one engine, so a first import of 300 games takes two to three hours; the player page fills in as it goes.

### Lichess puzzles

The worker loads the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0) when the table is empty, then again on the 2nd of each month. It streams the 300 MB download and keeps only the well-liked puzzles (popularity ≥ 80, at least 500 plays): about 2.8 million of 6.2 million, 1 to 2 GB in Postgres. Run `pnpm puzzles:import` to load them now; it takes a few minutes. Database dumps can skip the table (`pg_dump --exclude-table-data=lichess_puzzles`) and load it again with this command.

| Variable        | Default                   | What it does                                    |
| --------------- | ------------------------- | ----------------------------------------------- |
| `PUZZLES_LIMIT` | none                      | Loads only this many puzzles, for a quick setup |
| `PUZZLES_URL`   | the Lichess download link | Where to download `lichess_db_puzzle.csv.zst`   |

### Scouting a player

The worker's `scout` queue studies a chess.com or Lichess player before a rematch: their last 12 months of games (at most 300), their opening tree, and by depth either only what the site gives (quick), a depth-10 engine pass on their last 30 games (standard), or a full analysis of their last 50 (deep, after every player's own games). Run `pnpm scout <chesscom|lichess> <username> [quick|standard|deep]` with the worker running; a scout older than 7 days is fetched again. When the games are in, the worker measures the player's style (captures and checks, trades, castling, clock use per phase, time trouble, and with the engine their blunders and where they lose) and stores a prep report: their main openings and answers, their weakest and strongest openings, and the habits worth preparing for.

## Self-hosting

`infra/docker-compose.prod.yml` runs the whole app on one Linux server: Caddy (which gets the HTTPS certificate), the API, the worker, Maia-3 and Postgres. It needs Docker, a domain name that points to the server, and ports 80 and 443 open.

```sh
git clone https://github.com/chrismoussounda/sparring-chess.git && cd sparring-chess
install -m 600 infra/prod.env.example infra/.env.prod # then fill it in
SYZYGY_DEST=infra/syzygy bash infra/scripts/download-syzygy.sh # optional: endgame tablebases
infra/scripts/deploy.sh
```

CI publishes ARM64 images for each commit on `main`. On another processor, build them before deploying:

```sh
IMAGE_TAG=$(git rev-parse HEAD) docker compose --env-file infra/.env.prod -f infra/docker-compose.prod.yml --profile tools build
```

To update, run `git pull` then `infra/scripts/deploy.sh`. It saves the database, applies the migrations and starts the new version. If that version does not start, the one before it comes back, but the migrations stay applied.

`infra/scripts/backup.sh` saves the database to `infra/backups` and keeps 14 days of backups (`BACKUP_DIR` and `BACKUP_KEEP_DAYS` change that). Run it every night from cron, and copy the files to another machine:

```
0 2 * * * /path/to/sparring-chess/infra/scripts/backup.sh
```

`infra/scripts/restore.sh <file>` puts a backup back. The database it replaces stays as `sparring_before_restore` until the next restore.

## Privacy

Sparring is a personal open-source project run as a public demo. It keeps the usernames typed in, the public games imported from them, their analysis and the training built on them; with an account, the email, a password hash, linked sign-in accounts and an encrypted AI key with its provider address and model if one is saved. The only cookie is the sign-in cookie. Coach questions go to the configured model provider, and voice input uses the browser's speech recognition. The in-app `/privacy` page says the same and deletes a player's data.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Bugs and ideas go in [GitHub issues](https://github.com/chrismoussounda/sparring-chess/issues).

## Repository layout

```
apps/web        React PWA (Vite, Tailwind, i18next)
apps/api        Fastify HTTP + WebSocket API
apps/worker     Background jobs (pg-boss on Postgres)
packages/shared Types and logic shared by browser and server
packages/engine Native Stockfish process pool (UCI)
packages/import chess.com and Lichess clients (Node)
packages/tactics Attacks, pins and tactical motifs (port of the Lichess puzzler tagger)
packages/coach  Move reports, comment templates and language model providers
packages/db     Drizzle schema and migrations
packages/queue  pg-boss queues shared by the API and the worker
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
