import {
  buildMoveReport,
  humanSuggestions,
  suggestionViews,
  type EngineLine,
  type MoveReport,
  type SummaryGame,
} from '@sparring/coach';
import type {
  Analysis,
  ChanceAttemptRow,
  ChancePuzzleRow,
  GameDetailRow,
  GameListRow,
  LichessAttemptRow,
  LichessTrainingRow,
  MistakeRow,
  MoveReasonRow,
  PuzzleRow,
  SessionAttemptRow,
  WeaknessPositionRow,
} from '@sparring/db';
import {
  lichessGoal,
  lichessStart,
  type GameDetail,
  type GameListItem,
  type MistakeView,
  type MoveClass,
  type MoveExplanation,
  type MoveNote,
  type MoveView,
  type PuzzleData,
  type PuzzleSessionItem,
  type PuzzleView,
  type WeaknessPosition,
  type WeaknessRef,
} from '@sparring/shared';

type GameColumns = Omit<GameListRow, 'mistakeCount'>;

function gameView(game: GameColumns) {
  return {
    id: game.id,
    source: game.source,
    white: game.white,
    black: game.black,
    whiteRating: game.whiteRating,
    blackRating: game.blackRating,
    result: game.result,
    myColor: game.myColor,
    timeControl: game.timeControl,
    timeClass: game.timeClass,
    playedAt: game.playedAt.toISOString(),
    openingEco: game.openingEco,
    openingName: game.openingName,
    analysisStatus: game.analysisStatus,
    accuracy: { white: game.whiteAccuracy, black: game.blackAccuracy },
    firstOnline: game.firstOnline,
  };
}

export function listItem(row: GameListRow): GameListItem {
  return { ...gameView(row), mistakes: row.mistakeCount };
}

const SUGGESTION_CACHE_SIZE = 5000;
const suggestionCache = new Map<string, ReturnType<typeof suggestionViews>>();

// Suggestions take tens of milliseconds a ply and depend only on the engine output, which a
// review fetches again and again.
function cachedSuggestions(row: Analysis) {
  const key = `${row.fen}|${JSON.stringify(row.multipv)}|${JSON.stringify(row.human)}`;
  const cached = suggestionCache.get(key);
  if (cached) {
    suggestionCache.delete(key);
    suggestionCache.set(key, cached);
    return cached;
  }
  const views = suggestionViews(
    humanSuggestions({
      fen: row.fen,
      lines: row.multipv as EngineLine[],
      ...(row.human && { humanProbabilities: row.human }),
    }),
  );
  suggestionCache.set(key, views);
  if (suggestionCache.size > SUGGESTION_CACHE_SIZE) {
    suggestionCache.delete(suggestionCache.keys().next().value!);
  }
  return views;
}

export function moveView(row: Analysis): MoveView {
  return {
    ply: row.ply,
    fen: row.fen,
    uci: row.moveUci,
    classification: row.classification as MoveClass,
    winBefore: row.winBefore,
    winAfter: row.winAfter,
    evalCp: row.evalCp,
    mate: row.mate,
    bestMove: row.bestMove,
    pv: row.pv,
    clockMs: row.clockMs,
    note: (row.note as MoveNote | null) ?? null,
    explanation: (row.explanation as MoveExplanation | null) ?? null,
    suggestions: cachedSuggestions(row),
  };
}

export function mistakeView(row: MistakeRow): MistakeView {
  return {
    id: row.id,
    gameId: row.gameId,
    ply: row.ply,
    fen: row.fen,
    played: row.played,
    best: row.best,
    bestLine: row.bestLine,
    classification: row.classification as MoveClass,
    drop: row.drop,
    phase: row.phase,
    timeTrouble: row.timeTrouble,
    missedMotifs: row.missedMotifs,
    allowedMotifs: row.allowedMotifs,
    familyId: row.familyId,
    status: row.status,
    timesSeen: row.timesSeen,
  };
}

export function gameDetail(
  row: GameDetailRow,
  owner: Pick<GameDetail, 'player' | 'playerName' | 'canEdit'>,
  reasons: readonly MoveReasonRow[] = [],
): GameDetail {
  return {
    ...gameView(row),
    ...owner,
    pgn: row.pgn,
    moves: row.analyses.map(moveView),
    mistakes: row.mistakes.map(mistakeView),
    reasons: reasons.map((r) => ({
      ...r,
      verdict: { ...r.verdict, class: r.verdict.class as MoveClass },
    })),
  };
}

export function puzzleView(row: PuzzleRow): PuzzleView {
  const playerIsWhite = row.fen.split(' ')[1] === 'w';
  const puzzle = row.puzzle as PuzzleData | null;
  // The puzzle ends on the player's move, never on a reply they would not get to answer.
  const line = row.bestLine.length % 2 === 0 ? row.bestLine.slice(0, -1) : row.bestLine;
  return {
    id: row.id,
    source: 'mistake',
    gameId: row.gameId,
    ply: row.ply,
    fen: row.fen,
    line: puzzle?.line ?? (line.length > 0 ? line : [row.best]),
    steps: puzzle?.steps ?? [],
    goal: puzzle?.goal ?? null,
    ...(puzzle?.mateIn ? { mateIn: puzzle.mateIn } : {}),
    lost: puzzle?.lost ?? false,
    played: row.played,
    motifs: row.missedMotifs,
    allowed: row.allowedMotifs,
    explanation: (row.explanation as MoveExplanation | null) ?? null,
    status: row.status,
    timesSeen: row.timesSeen,
    timesFixed: row.timesFixed,
    opponent: playerIsWhite ? row.black : row.white,
    playedAt: row.playedAt.toISOString(),
  };
}

export function sessionItem(row: SessionAttemptRow): PuzzleSessionItem {
  const playerIsWhite = row.fen.split(' ')[1] === 'w';
  return {
    puzzleId: row.puzzleId,
    source: 'mistake',
    gameId: row.gameId,
    ply: row.ply,
    opponent: playerIsWhite ? row.black : row.white,
    playedAt: row.playedAt.toISOString(),
    motifs: row.missedMotifs,
    success: row.success,
    hints: row.hints,
    timeMs: row.timeMs,
    at: row.at.toISOString(),
    status: row.status,
    nextDueAt: row.nextDueAt?.toISOString() ?? null,
  };
}

export function chancePuzzleView(row: ChancePuzzleRow): PuzzleView {
  const puzzle = row.puzzle as PuzzleData;
  return {
    id: row.id,
    source: 'chance',
    gameId: null,
    ply: row.ply,
    fen: row.fen,
    line: puzzle.line,
    steps: puzzle.steps,
    goal: puzzle.goal,
    ...(puzzle.mateIn ? { mateIn: puzzle.mateIn } : {}),
    lost: puzzle.lost,
    played: row.played ?? '',
    motifs: [row.theme],
    allowed: [],
    explanation: null,
    status: row.status,
    timesSeen: row.timesSeen,
    timesFixed: row.timesFixed,
    opponent: '',
    playedAt: row.createdAt.toISOString(),
  };
}

export function chanceSessionItem(row: ChanceAttemptRow): PuzzleSessionItem {
  return {
    puzzleId: row.puzzleId,
    source: 'chance',
    gameId: null,
    ply: 0,
    opponent: '',
    playedAt: row.createdAt.toISOString(),
    motifs: [row.theme],
    success: row.success,
    hints: row.hints,
    timeMs: row.timeMs,
    at: row.at.toISOString(),
    status: row.status,
    nextDueAt: row.nextDueAt?.toISOString() ?? null,
  };
}

export function lichessPuzzleView(row: LichessTrainingRow, playerRating: number): PuzzleView {
  const start = lichessStart(row.fen, row.moves);
  const goal = lichessGoal(row.themes);
  return {
    id: row.id,
    source: 'lichess',
    gameId: null,
    ply: 0,
    fen: start.fen,
    lastMove: start.lastMove,
    line: start.line,
    steps: [],
    goal: goal?.goal ?? null,
    ...(goal && { mateIn: goal.mateIn }),
    lost: false,
    played: '',
    motifs: row.themes,
    allowed: [],
    explanation: null,
    status: row.status,
    timesSeen: row.timesSeen,
    timesFixed: row.timesFixed,
    opponent: '',
    playedAt: '',
    lichess: { rating: row.rating, plays: row.plays, playerRating: Math.round(playerRating) },
  };
}

export function lichessSessionItem(row: LichessAttemptRow): PuzzleSessionItem {
  return {
    puzzleId: row.puzzleId,
    source: 'lichess',
    gameId: null,
    ply: 0,
    opponent: '',
    playedAt: row.at.toISOString(),
    motifs: row.themes,
    success: row.success,
    hints: row.hints,
    timeMs: row.timeMs,
    at: row.at.toISOString(),
    status: row.status,
    nextDueAt: row.nextDueAt?.toISOString() ?? null,
  };
}

export function summaryGame(
  game: GameDetailRow,
  reasons: readonly MoveReasonRow[] = [],
): SummaryGame {
  const said = new Map(reasons.map((r) => [r.ply, r.text]));
  const accuracy = { white: game.whiteAccuracy, black: game.blackAccuracy };
  return {
    myColor: game.myColor,
    result: game.result as SummaryGame['result'],
    opening: game.openingName,
    accuracy: {
      player: accuracy[game.myColor],
      opponent: accuracy[game.myColor === 'white' ? 'black' : 'white'],
    },
    mistakes: game.mistakes.map((m) => ({
      ...m,
      classification: m.classification as MoveClass,
      ...(said.has(m.ply) && { reason: said.get(m.ply)! }),
    })),
  };
}

export function moveReport(game: GameDetailRow, ply: number): MoveReport | null {
  const row = game.analyses.find((a) => a.ply === ply);
  if (!row) return null;
  const next = game.analyses.find((a) => a.ply === ply + 1);
  return buildMoveReport({
    fen: row.fen,
    played: row.moveUci,
    linesBefore: row.multipv as EngineLine[],
    linesAfter: (next?.multipv as EngineLine[] | undefined) ?? [],
    ...(row.human && { humanProbabilities: row.human }),
  });
}

export function weaknessPosition(ref: WeaknessRef) {
  return (row: WeaknessPositionRow): WeaknessPosition => {
    const missed = row.missedMotifs.includes(ref.key);
    const allowed = row.allowedMotifs.includes(ref.key);
    return {
      mistakeId: row.id,
      gameId: row.gameId,
      ply: row.ply,
      fen: row.fen,
      played: row.played,
      best: row.best,
      classification: row.classification as MoveClass,
      drop: row.drop,
      ...(ref.kind === 'idea' && {
        idea: missed && allowed ? 'both' : missed ? 'missed' : 'allowed',
      }),
      opponent: row.myColor === 'white' ? row.black : row.white,
      playedAt: row.playedAt.toISOString(),
      status: row.status,
      timesSeen: row.timesSeen,
      nextDueAt: row.nextDueAt?.toISOString() ?? null,
    };
  };
}
