import {
  buildMoveReport,
  explainMove,
  HUMAN_LEVEL_STEP,
  keptProbabilities,
  lineStart,
  noteOf,
  takeBackLine,
  takeBackOf,
  type EngineLine,
  type HumanModel,
  type MoveReport,
} from '@sparring/coach';
import type { AnalysisRow, AnalysisStore, PendingGame } from '@sparring/db';
import { EngineTimeoutError } from '@sparring/engine';
import {
  gameAccuracy,
  isError,
  negateScore,
  parsePgn,
  positionKey,
  replay,
  scoreToCp,
  timeClassOf,
  toLichess,
  type GameAccuracy,
  type MoveExplanation,
  type Score,
  type Side,
} from '@sparring/shared';
import type { Logger } from 'pino';

export const MULTI_PV = 3;

export interface LinesProvider {
  lines(fen: string): Promise<EngineLine[]>;
}

export interface PlyResult {
  ply: number;
  fen: string;
  uci: string;
  linesBefore: EngineLine[];
  report: MoveReport;
  clockMs: number | null;
  human: Record<string, number> | null;
  explanation: MoveExplanation | null;
}

export interface GameAnalysis {
  plies: PlyResult[];
  accuracy: GameAccuracy;
}

export function cachedLines(
  provider: LinesProvider,
  store: Pick<AnalysisStore, 'cached' | 'cache'>,
  depth: number,
): LinesProvider {
  return {
    async lines(fen) {
      const key = `${depth}|${MULTI_PV}|${positionKey(fen)}`;
      const hit = (await store.cached(key)) as EngineLine[] | undefined;
      if (hit) return hit;
      const lines = await provider.lines(fen);
      await store.cache(key, lines);
      return lines;
    },
  };
}

const whiteScore = (score: Score, whiteToMove: boolean) =>
  whiteToMove ? score : negateScore(score);

export interface HumanInput {
  model: HumanModel;
  /** Lichess-scale ratings. */
  ratings: Record<Side, number>;
}

/** A game with no rating is guessed at an average club level. */
const DEFAULT_RATING = 1500;

/** The players' ratings on the Lichess scale Maia-3 was trained on. */
export function maiaRatings(game: {
  source: string;
  timeControl: string | null;
  whiteRating: number | null;
  blackRating: number | null;
}): Record<Side, number> {
  const white = game.whiteRating ?? game.blackRating ?? DEFAULT_RATING;
  const black = game.blackRating ?? game.whiteRating ?? DEFAULT_RATING;
  if (game.source === 'lichess') return { white, black };
  const timeClass = timeClassOf(game.timeControl);
  return { white: toLichess(white, timeClass), black: toLichess(black, timeClass) };
}

/** Null when the model fails: the analysis goes on without it. */
async function humanProbabilities(
  human: HumanInput | undefined,
  startFen: string,
  moves: readonly string[],
): Promise<Record<string, number>[] | null> {
  if (!human || moves.length === 0) return null;
  const whiteFirst = startFen.split(' ')[1] !== 'b';
  const positions = moves.map((_, i) => {
    const mover: Side = (i % 2 === 0) === whiteFirst ? 'white' : 'black';
    const other: Side = mover === 'white' ? 'black' : 'white';
    return {
      fen: startFen,
      moves: moves.slice(0, i),
      eloSelf: human.ratings[mover] + HUMAN_LEVEL_STEP,
      eloOppo: human.ratings[other],
    };
  });
  return human.model(positions).catch(() => null);
}

async function explanationOf(
  report: MoveReport,
  provider: LinesProvider,
): Promise<MoveExplanation | null> {
  if (!noteOf(report) && !isError(report.classification.class)) return null;
  const explanation = explainMove(report);
  if (!explanation) return null;
  const start = lineStart(report, explanation);
  const take = takeBackOf(start.fen, explanation.line);
  if (!take) return explanation;
  // The take-back is an extra: a failed lookup must not fail the whole game.
  const lines = await provider.lines(take.fen).catch(() => null);
  if (!lines) return explanation;
  const takeBack = takeBackLine(take, lines, start.score);
  return takeBack ? { ...explanation, takeBack } : explanation;
}

export async function analyseGame(
  pgn: string,
  provider: LinesProvider,
  human?: HumanInput,
): Promise<GameAnalysis> {
  const parsed = parsePgn(pgn);
  if (!parsed) throw new Error('Unreadable PGN');
  const fens = [
    parsed.startFen,
    ...replay(parsed.startFen, parsed.moves).moves.map((m) => m.fenAfter),
  ];
  const [lines, probabilities] = await Promise.all([
    Promise.all(fens.map((fen) => provider.lines(fen))),
    humanProbabilities(human, parsed.startFen, parsed.moves),
  ]);

  const plies: PlyResult[] = [];
  const whiteCps: number[] = [];
  parsed.moves.forEach((uci, i) => {
    const moveProbabilities = probabilities?.[i];
    const report = buildMoveReport({
      fen: fens[i]!,
      played: uci,
      linesBefore: lines[i]!,
      linesAfter: lines[i + 1]!,
      ...(moveProbabilities && { humanProbabilities: moveProbabilities }),
    });
    if (!report) return;
    plies.push({
      ply: i + 1,
      fen: fens[i]!,
      uci,
      linesBefore: lines[i]!,
      report,
      clockMs: parsed.clocksMs[i] ?? null,
      human: moveProbabilities ? keptProbabilities(moveProbabilities, uci, lines[i]!) : null,
      explanation: null,
    });
    whiteCps.push(scoreToCp(whiteScore(report.scoreAfter, report.color === 'white')));
  });
  await Promise.all(
    plies.map(async (result) => {
      result.explanation = await explanationOf(result.report, provider);
    }),
  );
  const firstMover = parsed.startFen.split(' ')[1] === 'b' ? 'black' : 'white';
  return { plies, accuracy: gameAccuracy(whiteCps, firstMover) };
}

export function toRows(gameId: string, analysis: GameAnalysis, depth: number): AnalysisRow[] {
  return analysis.plies.map(
    ({ ply, fen, uci, linesBefore, report, clockMs, human, explanation }) => {
      const best = whiteScore(report.scoreBefore, report.color === 'white');
      const note = noteOf(report);
      return {
        gameId,
        ply,
        fen,
        moveUci: uci,
        evalCp: 'cp' in best ? best.cp || 0 : null,
        mate: 'mate' in best ? best.mate : null,
        bestMove: report.best?.uci ?? null,
        pv: [...(linesBefore[0]?.moves ?? [])].slice(0, 12),
        multipv: linesBefore.map((l) => ({ moves: l.moves.slice(0, 12), score: l.score })),
        classification: report.classification.class,
        winBefore: report.classification.winBefore,
        winAfter: report.classification.winAfter,
        depth,
        clockMs,
        note,
        explanation,
        human,
      };
    },
  );
}

export interface AnalyseDeps {
  store: AnalysisStore;
  provider: LinesProvider;
  human?: HumanModel;
  depth: number;
  log: Logger;
  onAnalysed?: (game: PendingGame, analysis: GameAnalysis) => Promise<void>;
}

/** Analyses one game per run, so every player's queue advances in turn. */
export async function analyseNextGame(deps: AnalyseDeps, playerId: string) {
  const game = await deps.store.claimNextGame(playerId);
  if (!game) return { gameId: null, more: false };
  try {
    const human = deps.human && { model: deps.human, ratings: maiaRatings(game) };
    const analysis = await analyseGame(game.pgn, deps.provider, human).catch((err: unknown) => {
      if (!(err instanceof EngineTimeoutError)) throw err;
      // One slow position must not fail the game for good; cached positions make the retry cheap.
      deps.log.warn({ err, gameId: game.id }, 'engine timed out, retrying the game once');
      return analyseGame(game.pgn, deps.provider, human);
    });
    // Before the game is marked done: readers of a done game expect its mistakes to be there.
    await deps.onAnalysed?.(game, analysis);
    await deps.store.saveAnalysis(
      game.id,
      toRows(game.id, analysis, deps.depth),
      analysis.accuracy,
    );
  } catch (err) {
    deps.log.error({ err, gameId: game.id }, 'analysis failed');
    await deps.store.failGame(game.id);
  }
  return { gameId: game.id, more: await deps.store.hasPendingGames(playerId) };
}
