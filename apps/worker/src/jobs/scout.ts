import type { HumanModel } from '@sparring/coach';
import type { ScoutGameRow, ScoutPositionRow, ScoutStore } from '@sparring/db';
import { EngineTimeoutError } from '@sparring/engine';
import {
  chesscomArchive,
  chesscomArchives,
  chesscomRatings,
  lichessGames,
  lichessUser,
  type Fetch,
} from '@sparring/import';
import {
  buildScout,
  fromChesscom,
  fromLichess,
  lichessGameSchema,
  negateScore,
  openingPositions,
  parsePgn,
  SCOUT_ENGINE,
  SCOUT_MAX_GAMES,
  SCOUT_MONTHS,
  scoreToCp,
  type ChesscomGame,
  type GameRecord,
  type LichessGame,
  type ScoutRatings,
} from '@sparring/shared';
import type { Logger } from 'pino';
import { analyseGame, maiaRatings, type GameAnalysis, type LinesProvider } from './analyse.js';
import { patiently } from './sync.js';

export interface ScoutDeps {
  store: ScoutStore;
  fetch: Fetch;
  log: Logger;
  /** The standard pass's shallow search, and the full analysis the deep pass shares with players' games. */
  engines: { standard: LinesProvider; deep: LinesProvider; deepDepth: number };
  human?: HumanModel;
  /** True while players' own games wait for analysis: the deep pass goes behind them. */
  ownAnalysisBusy?: () => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

export const SCOUT_BUSY_DELAY_MS = 60_000;

interface Fetched {
  displayName: string;
  ratings: ScoutRatings;
  games: Omit<ScoutGameRow, 'scoutId'>[];
}

class UnknownPlayer extends Error {
  constructor() {
    super('not-found');
  }
}

function gameRow(
  record: GameRecord,
  site: { accuracy: number | null; evals: number[] | null },
): Omit<ScoutGameRow, 'scoutId'> {
  const white = record.myColor === 'white';
  return {
    externalId: record.externalId,
    playedAt: record.playedAt,
    color: record.myColor,
    result: record.result,
    timeControl: record.timeControl,
    timeClass: record.timeClass,
    rating: white ? record.whiteRating : record.blackRating,
    opponent: white ? record.black : record.white,
    opponentRating: white ? record.blackRating : record.whiteRating,
    openingEco: record.openingEco,
    openingName: record.openingName,
    pgn: record.pgn,
    accuracy: site.accuracy,
    evals: site.evals,
    evalSource: site.evals ? 'site' : null,
  };
}

const monthKey = (date: Date) =>
  `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

function since(now: Date) {
  const date = new Date(now);
  date.setUTCMonth(date.getUTCMonth() - SCOUT_MONTHS);
  return date;
}

async function fetchChesscom(deps: ScoutDeps, username: string): Promise<Fetched> {
  const ratings = await patiently(deps, () => chesscomRatings(deps.fetch, username));
  if (!ratings) throw new UnknownPlayer();
  const cutoff = since(deps.now?.() ?? new Date());
  const archives = await patiently(deps, () => chesscomArchives(deps.fetch, username));
  const games: Fetched['games'] = [];
  let displayName = username;
  for (const url of [...archives].reverse()) {
    if (games.length >= SCOUT_MAX_GAMES || url.slice(-7) < monthKey(cutoff)) break;
    const archive = await patiently(deps, () => chesscomArchive(deps.fetch, url));
    if (!archive.changed) continue;
    const month: [ChesscomGame, GameRecord][] = [];
    for (const game of archive.games) {
      const record = fromChesscom(game, username);
      if (record && record.playedAt >= cutoff) month.push([game, record]);
    }
    month.sort(([, a], [, b]) => b.playedAt.getTime() - a.playedAt.getTime());
    for (const [game, record] of month.slice(0, SCOUT_MAX_GAMES - games.length)) {
      displayName = record.myColor === 'white' ? game.white.username : game.black.username;
      games.push(
        gameRow(record, { accuracy: game.accuracies?.[record.myColor] ?? null, evals: null }),
      );
    }
  }
  return { displayName, ratings, games };
}

/** Lichess sends one evaluation per move; a game that ends in mate has none after the mating move. */
function lichessEvals(game: LichessGame, moves: number): number[] | null {
  const analysis = game.analysis;
  if (!analysis || analysis.length < moves - 1 || analysis.length > moves) return null;
  const evals = analysis.map((e) =>
    e.mate !== undefined ? scoreToCp({ mate: e.mate }) : (e.eval ?? 0),
  );
  if (evals.length < moves) evals.push(evals.at(-1) ?? 0);
  return evals;
}

async function fetchLichess(deps: ScoutDeps, username: string): Promise<Fetched> {
  const user = await patiently(deps, () => lichessUser(deps.fetch, username));
  if (!user) throw new UnknownPlayer();
  const cutoff = since(deps.now?.() ?? new Date());
  const games: Fetched['games'] = [];
  await patiently(deps, async () => {
    games.length = 0;
    const options = { since: cutoff.getTime(), max: SCOUT_MAX_GAMES, analysis: true };
    for await (const raw of lichessGames(deps.fetch, username, options)) {
      const parsed = lichessGameSchema.safeParse(raw);
      const record = parsed.success ? fromLichess(parsed.data, username) : null;
      if (!parsed.success || !record) continue;
      games.push(
        gameRow(record, {
          accuracy: parsed.data.players[record.myColor].analysis?.accuracy ?? null,
          evals: lichessEvals(parsed.data, record.moves.length),
        }),
      );
    }
  });
  return { displayName: user.username, ratings: user.ratings, games };
}

/** Every opening move of the games, both sides', counted with the games' results. */
export function scoutTree(games: Fetched['games']): ScoutPositionRow[] {
  const tree = new Map<string, ScoutPositionRow>();
  for (const game of games) {
    for (const { position, uci, san } of openingPositions(game.pgn)) {
      const key = `${game.color} ${position} ${uci}`;
      const row = tree.get(key) ?? {
        color: game.color,
        position,
        uci,
        san,
        white: 0,
        draws: 0,
        black: 0,
      };
      if (game.result === '1-0') row.white++;
      else if (game.result === '0-1') row.black++;
      else row.draws++;
      tree.set(key, row);
    }
  }
  return [...tree.values()];
}

async function finishScout(deps: ScoutDeps, scoutId: string) {
  const built = buildScout(await deps.store.games(scoutId));
  await deps.store.markReady(scoutId, deps.now?.() ?? new Date(), built);
}

export type ScoutStep = { next: 'analyse'; delayMs?: number } | { next: null };

/** Downloads the last year of games (at most 300), builds the opening tree, then hands over to the engine pass. */
export async function fetchScout(deps: ScoutDeps, scoutId: string): Promise<ScoutStep> {
  const scout = await deps.store.scout(scoutId);
  if (!scout) return { next: null };
  await deps.store.setStatus(scoutId, 'fetching');
  try {
    const fetched =
      scout.source === 'chesscom'
        ? await fetchChesscom(deps, scout.username)
        : await fetchLichess(deps, scout.username);
    await deps.store.saveFetched(scoutId, {
      ...fetched,
      ratings: fetched.ratings as Record<string, number>,
      positions: scoutTree(fetched.games),
    });
  } catch (err) {
    deps.log.error({ err, scoutId }, 'scout fetch failed');
    await deps.store.setStatus(scoutId, 'failed', err instanceof Error ? err.message : String(err));
    return { next: null };
  }
  // The depth may have gone up while the games downloaded.
  const depth = (await deps.store.scout(scoutId))?.depth ?? scout.depth;
  if (SCOUT_ENGINE[depth].games === 0) {
    await finishScout(deps, scoutId);
    return { next: null };
  }
  await deps.store.setStatus(scoutId, 'analysing');
  return { next: 'analyse' };
}

/** White's evaluation and the move class per ply; a ply without a report (no engine line) keeps the evaluation before it. */
function perPly(analysis: GameAnalysis, moves: number) {
  const byPly = new Map(analysis.plies.map((p) => [p.ply, p.report]));
  const evals: number[] = [];
  const classes: string[] = [];
  for (let ply = 1; ply <= moves; ply++) {
    const report = byPly.get(ply);
    const score =
      report && (report.color === 'white' ? report.scoreAfter : negateScore(report.scoreAfter));
    evals.push(score ? scoreToCp(score) : (evals.at(-1) ?? 0));
    classes.push(report?.classification.class ?? 'good');
  }
  return { evals, classes };
}

/** Runs the engine on one game per call, so a deep scout never holds the queue for long. */
export async function analyseScoutGame(deps: ScoutDeps, scoutId: string): Promise<ScoutStep> {
  const scout = await deps.store.scout(scoutId);
  if (!scout || scout.status !== 'analysing') return { next: null };
  const deep = scout.depth === 'deep';
  const { games } = SCOUT_ENGINE[scout.depth];
  const depth = SCOUT_ENGINE[scout.depth].depth ?? deps.engines.deepDepth;
  const game = await deps.store.nextToAnalyse(scoutId, games, depth);
  if (!game) {
    await finishScout(deps, scoutId);
    return { next: null };
  }
  if (deep && (await deps.ownAnalysisBusy?.())) {
    return { next: 'analyse', delayMs: SCOUT_BUSY_DELAY_MS };
  }

  const provider = deep ? deps.engines.deep : deps.engines.standard;
  const white = game.color === 'white';
  const human =
    deep && deps.human
      ? {
          model: deps.human,
          ratings: maiaRatings({
            source: scout.source,
            timeControl: game.timeControl,
            whiteRating: white ? game.rating : game.opponentRating,
            blackRating: white ? game.opponentRating : game.rating,
          }),
        }
      : undefined;
  try {
    const analysis = await analyseGame(game.pgn, provider, human).catch((err: unknown) => {
      if (!(err instanceof EngineTimeoutError)) throw err;
      return analyseGame(game.pgn, provider, human);
    });
    const { evals, classes } = perPly(analysis, parsePgn(game.pgn)?.moves.length ?? 0);
    await deps.store.saveEvals(scoutId, game.externalId, {
      evals,
      classes: deep ? classes : null,
      accuracy: analysis.accuracy[game.color],
      depth,
    });
  } catch (err) {
    // An empty pass marks the game done, so one broken game cannot stall the scout.
    deps.log.error({ err, scoutId, game: game.externalId }, 'scout analysis failed');
    await deps.store.saveEvals(scoutId, game.externalId, {
      evals: [],
      classes: null,
      accuracy: null,
      depth,
    });
  }
  return { next: 'analyse' };
}
