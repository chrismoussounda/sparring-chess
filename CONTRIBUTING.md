# Contributing to Sparring

Thanks for your interest. Sparring is a personal open-source project: bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for a feature

Open an [issue](https://github.com/chrismoussounda/sparring-chess/issues/new/choose) with the bug or feature template. For a bug, say what you did, what you expected and what happened, with the browser, the device and, when it helps, the position (FEN or PGN).

Please do not post API keys, passwords or session cookies in an issue.

## Setting up

Follow [Development](./README.md#development) in the README: Node 24, pnpm 10 and Docker for Postgres and the Maia-3 service. The coach works without an API key; set `COACH_API_KEY` in `.env` to try it on a real model.

## Making a change

1. Fork the repository and create a branch from `main`: `feat/…`, `fix/…`, `docs/…` or `chore/…`.
2. Keep the change focused. Add or update tests for new logic (Vitest, next to the code).
3. Every user-facing string goes in English **and** French (`apps/web/src/i18n/locales/{en,fr}.json`). Write the French as natural French, not a word-for-word copy of the English.
4. When players will notice the change, add a line in both languages to `apps/web/src/whatsNew/notes.json`, under the next version: the app shows it after the update.
5. Check UI changes in a real browser at phone width (390×844) and on desktop, in light and dark mode.
6. Comments explain a _why_ or an outside constraint, not what the code already says.

Before opening the pull request, run:

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
```

The API and worker tests need Postgres (`pnpm services:up`), and the engine tests need Stockfish (`pnpm engines:download`).

## Commits and pull requests

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary` in lowercase, e.g. `fix(web): keep the clock running after a takeback`. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`. Scopes are the workspace or area: `web`, `api`, `worker`, `shared`, `db`, `engine`, `coach`, `import`, `tactics`.
- Add a line or two after the summary saying why, when it is not obvious.
- A pull request can hold several focused commits; only its last commit has to pass the checks. Fill in the pull request template.

## License

By contributing, you agree that your contributions are licensed under the [AGPL-3.0-or-later](./LICENSE), like the rest of the project.
