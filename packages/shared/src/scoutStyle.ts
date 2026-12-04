import { Chess, type Move, type PieceSymbol } from 'chess.js';
import { parseUci, sideOf, type Side } from './chess/game.js';
import { PHASES, phaseOf, type Phase } from './chess/structure.js';
import { WIN_DROP } from './eval/classify.js';
import { winPercentFromCp } from './eval/win.js';
import { baseTimeMs, incrementMs, inTimeTrouble } from './games/clock.js';
import { parsePgn } from './games/pgn.js';
import type { GameRecord } from './games/record.js';

export interface ScoutGame {
  color: Side;
  result: GameRecord['result'];
  pgn: string;
  timeControl: string | null;
  openingName: string | null;
  accuracy: number | null;
  evals: number[] | null;
  classes: string[] | null;
}

/** Queens traded by move 20 counts as a game steered into a queenless middlegame. */
export const QUEENS_OFF_PLY = 40;
/** Style biases are kept within these bounds so a small sample cannot make a caricature. */
export const STYLE_BIAS_RANGE = [-0.5, 1] as const;
/** Fewer games than this and a figure is too noisy to report. */
export const SCOUT_MIN_SAMPLE = 5;

export interface MoveRates {
  captures: number;
  checks: number;
  /** Captures of an equal piece that are taken back at once. */
  trades: number;
}

export interface ScoutClock {
  games: number;
  /** Share of the time they spent that went to each phase. */
  phaseShare: Record<Phase, number>;
  /** Average think time per move in each phase, as a share of the base time. */
  moveShare: Record<Phase, number>;
  /** Share of games where their clock fell under a tenth of the base time. */
  timeTrouble: number;
}

export interface ScoutEngine {
  games: number;
  blunders: number;
  mistakes: number;
  /** Lost games by the phase of their worst move; `none` when no move was a mistake. */
  lossesByPhase: Record<Phase | 'none', number>;
}

export interface ScoutStyle {
  version: 1;
  games: number;
  accuracy: number | null;
  rates: MoveRates;
  /**
   * How much more often than their opponents in the same games they capture or check (0.3 = 30 %
   * more), and capture into trades. The opponents are the baseline because they share the level.
   */
  aggression: number;
  tradeTendency: number;
  queensOff: { games: number; share: number };
  castling: { games: number; kingside: number; queenside: number; none: number };
  losses: number;
  timeouts: number;
  clock: ScoutClock | null;
  engine: ScoutEngine | null;
}

export interface ReplayedPly {
  san: string;
  side: Side;
  phase: Phase;
  capture: boolean;
  check: boolean;
  trade: boolean;
  castle: 'kingside' | 'queenside' | null;
  clockMs: number | null;
}

export interface ReplayedGame {
  game: ScoutGame;
  plies: ReplayedPly[];
  queensOffAt: number | null;
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const isTrade = (move: Move, next: Move | undefined) =>
  !!move.captured &&
  move.captured !== 'p' &&
  VALUE[move.captured] === VALUE[move.piece] &&
  !!next?.captured &&
  next.to === move.to;

export function replayScoutGame(game: ScoutGame): ReplayedGame | null {
  const parsed = parsePgn(game.pgn);
  if (!parsed) return null;
  const chess = new Chess(parsed.startFen);
  const moves: { move: Move; phase: Phase }[] = [];
  let queensOffAt: number | null = null;
  for (const [ply, lan] of parsed.moves.entries()) {
    const phase = phaseOf(chess.fen(), ply);
    moves.push({ move: chess.move(parseUci(lan)), phase });
    if (queensOffAt === null && !/q/i.test(chess.fen().split(' ')[0]!)) queensOffAt = ply + 1;
  }
  return {
    game,
    queensOffAt,
    plies: moves.map(({ move, phase }, i) => ({
      san: move.san,
      side: sideOf(move.color),
      phase,
      capture: !!move.captured,
      check: /[+#]$/.test(move.san),
      trade: isTrade(move, moves[i + 1]?.move),
      castle: move.isKingsideCastle() ? 'kingside' : move.isQueensideCastle() ? 'queenside' : null,
      clockMs: parsed.clocksMs[i] ?? null,
    })),
  };
}

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
const average = (values: number[]) =>
  values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;
const zeroPhases = (): Record<Phase, number> => ({ opening: 0, middlegame: 0, endgame: 0 });

function bias(mine: number, theirs: number): number {
  if (theirs <= 0) return 0;
  const [low, high] = STYLE_BIAS_RANGE;
  return Math.min(high, Math.max(low, mine / theirs - 1));
}

function rates(plies: ReplayedPly[]): MoveRates {
  return {
    captures: ratio(plies.filter((p) => p.capture).length, plies.length),
    checks: ratio(plies.filter((p) => p.check).length, plies.length),
    trades: ratio(plies.filter((p) => p.trade).length, plies.length),
  };
}

export const lostGame = (game: Pick<ScoutGame, 'color' | 'result'>) =>
  game.result === (game.color === 'white' ? '0-1' : '1-0');

const lostOnTime = (game: ScoutGame) =>
  lostGame(game) && /\[Termination "[^"]*(on time|time forfeit)[^"]*"\]/i.test(game.pgn);

function clockHabits(replayed: ReplayedGame[]): ScoutClock | null {
  const spent = zeroPhases();
  const moves = zeroPhases();
  let games = 0;
  let troubled = 0;
  for (const { game, plies } of replayed) {
    const base = baseTimeMs(game.timeControl);
    if (base === null || plies.some((p) => p.clockMs === null)) continue;
    const increment = incrementMs(game.timeControl);
    games++;
    let previous = base;
    let trouble = false;
    for (const ply of plies.filter((p) => p.side === game.color)) {
      const used = Math.max(0, previous - ply.clockMs! + increment);
      previous = ply.clockMs!;
      spent[ply.phase] += used / base;
      moves[ply.phase]++;
      trouble ||= inTimeTrouble(ply.clockMs, base);
    }
    if (trouble) troubled++;
  }
  if (games === 0) return null;
  const total = PHASES.reduce((sum, p) => sum + spent[p], 0);
  const per = (f: (p: Phase) => number) =>
    Object.fromEntries(PHASES.map((p) => [p, f(p)])) as Record<Phase, number>;
  return {
    games,
    phaseShare: per((p) => ratio(spent[p], total)),
    moveShare: per((p) => ratio(spent[p], moves[p])),
    timeTrouble: troubled / games,
  };
}

/** Each of their moves with the win percentage it lost, from the engine's evaluations. */
function judgedMoves({ game, plies }: ReplayedGame) {
  const { evals, classes } = game;
  if (!evals || evals.length !== plies.length) return null;
  const sign = game.color === 'white' ? 1 : -1;
  return plies.flatMap((ply, i) => {
    if (ply.side !== game.color) return [];
    const before = winPercentFromCp(sign * (i === 0 ? 0 : evals[i - 1]!));
    const drop = Math.max(0, before - winPercentFromCp(sign * evals[i]!));
    const cls =
      classes?.[i] ??
      (drop >= WIN_DROP.blunder ? 'blunder' : drop >= WIN_DROP.mistake ? 'mistake' : 'good');
    return [{ phase: ply.phase, drop, cls }];
  });
}

function engineHabits(replayed: ReplayedGame[]): ScoutEngine | null {
  let games = 0;
  let blunders = 0;
  let mistakes = 0;
  const lossesByPhase: ScoutEngine['lossesByPhase'] = { ...zeroPhases(), none: 0 };
  for (const entry of replayed) {
    const judged = judgedMoves(entry);
    if (!judged) continue;
    games++;
    blunders += judged.filter((m) => m.cls === 'blunder').length;
    mistakes += judged.filter((m) => m.cls === 'mistake' || m.cls === 'missed-win').length;
    if (!lostGame(entry.game)) continue;
    const worst = judged.reduce<(typeof judged)[number] | undefined>(
      (w, m) => (!w || m.drop > w.drop ? m : w),
      undefined,
    );
    lossesByPhase[worst && worst.drop >= WIN_DROP.mistake ? worst.phase : 'none']++;
  }
  if (games === 0) return null;
  return { games, blunders: blunders / games, mistakes: mistakes / games, lossesByPhase };
}

export function scoutStyle(replayed: ReplayedGame[]): ScoutStyle {
  const own = replayed.flatMap(({ game, plies }) => plies.filter((p) => p.side === game.color));
  const theirs = replayed.flatMap(({ game, plies }) => plies.filter((p) => p.side !== game.color));
  const mine = rates(own);
  const other = rates(theirs);

  const queensSample = replayed.filter(
    (r) => r.plies.length >= QUEENS_OFF_PLY || r.queensOffAt !== null,
  );
  const queensOff = queensSample.filter(
    (r) => r.queensOffAt !== null && r.queensOffAt <= QUEENS_OFF_PLY,
  ).length;

  const castles = replayed.map(
    ({ game, plies }) => plies.find((p) => p.side === game.color && p.castle)?.castle ?? null,
  );
  const castlingSample = replayed.filter((r, i) => castles[i] || r.plies.length >= QUEENS_OFF_PLY);
  const castled = (side: 'kingside' | 'queenside') => castles.filter((c) => c === side).length;
  const castlingGames = castlingSample.length;

  const games = replayed.map((r) => r.game);
  return {
    version: 1,
    games: games.length,
    accuracy: average(games.flatMap((g) => (g.accuracy === null ? [] : [g.accuracy]))),
    rates: mine,
    aggression: bias(mine.captures + mine.checks, other.captures + other.checks),
    tradeTendency: bias(mine.trades, other.trades),
    queensOff: { games: queensSample.length, share: ratio(queensOff, queensSample.length) },
    castling: {
      games: castlingGames,
      kingside: ratio(castled('kingside'), castlingGames),
      queenside: ratio(castled('queenside'), castlingGames),
      none: ratio(castlingGames - castled('kingside') - castled('queenside'), castlingGames),
    },
    losses: games.filter(lostGame).length,
    timeouts: games.filter(lostOnTime).length,
    clock: clockHabits(replayed),
    engine: engineHabits(replayed),
  };
}
