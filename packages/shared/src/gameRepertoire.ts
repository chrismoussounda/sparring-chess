import { Chess } from 'chess.js';
import type { CardStatus } from './drill.js';
import { parseUci, positionKey } from './chess/game.js';
import { positionAfter, type RepertoireColor, type RepertoireMove } from './repertoire.js';

const START = positionKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

export interface OpeningPly {
  /** 1 for White's first move. */
  ply: number;
  position: string;
  uci: string;
  san: string;
  /** Win percentage points the move lost, from the mover's side; null before analysis. */
  drop: number | null;
  best: string | null;
}

export interface OpeningGame {
  /** 1 for a win, 0.5 for a draw, 0 for a loss, from the player's side. */
  score: number;
  playedAt: Date;
  plies: OpeningPly[];
}

export type OpeningVerdict = 'sound' | 'playable' | 'problem';

export interface OwnMoveReport {
  position: string;
  uci: string;
  san: string;
  /** The moves from the start to this position. */
  line: string[];
  games: number;
  /** The player's average score after this move, 0–1. */
  score: number;
  /** Average win percentage points lost, over the analysed games; null when none is analysed. */
  drop: number | null;
  verdict: OpeningVerdict;
  /** The engine's move when it differs from the player's and the verdict is not sound. */
  better: { uci: string; san: string } | null;
}

export interface GameMove extends RepertoireMove {
  /** The moves from the start to this position. */
  line: string[];
}

export interface GameRepertoire {
  moves: GameMove[];
  own: OwnMoveReport[];
}

export const FROM_GAMES = {
  /** A position counts once the player reached it in this many games. */
  minGames: 3,
  /** An own move counts once the player chose it in this many games. */
  minOwnGames: 2,
  /** Opponent replies kept: met in at least this many games and this share of the visits. */
  minReplies: 2,
  minReplyShare: 0.1,
  maxPlies: 24,
  /** Average win points lost: under `sound` the move is fine, from `problem` it needs a fix. */
  sound: 1.5,
  problem: 3,
} as const;

interface Tally {
  san: string;
  games: number;
  score: number;
  drops: number[];
  bests: Map<string, number>;
}

const mostCommon = (counts: Map<string, number>) =>
  [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

function sanOf(position: string, uci: string): string | null {
  try {
    return new Chess(`${position} 0 1`).move(parseUci(uci)).san;
  } catch {
    return null;
  }
}

export function verdictOf(drop: number | null): OpeningVerdict {
  if (drop === null || drop < FROM_GAMES.sound) return 'sound';
  return drop >= FROM_GAMES.problem ? 'problem' : 'playable';
}

/**
 * The repertoire the player's own games show: where they reached a position often enough, the
 * move they play most; the replies they often meet. Each own move carries a verdict from the
 * engine's analysis and the better move when it needs one.
 */
export function repertoireFromGames(
  color: RepertoireColor,
  games: readonly OpeningGame[],
  options: Partial<typeof FROM_GAMES> = {},
): GameRepertoire {
  const o = { ...FROM_GAMES, ...options };
  const visits = new Map<string, number>();
  const tallies = new Map<string, Map<string, Tally>>();
  for (const game of games) {
    for (const ply of game.plies) {
      if (ply.ply > o.maxPlies) break;
      visits.set(ply.position, (visits.get(ply.position) ?? 0) + 1);
      const moves = tallies.get(ply.position) ?? new Map<string, Tally>();
      tallies.set(ply.position, moves);
      const tally = moves.get(ply.uci) ?? {
        san: ply.san,
        games: 0,
        score: 0,
        drops: [],
        bests: new Map<string, number>(),
      };
      moves.set(ply.uci, tally);
      tally.games += 1;
      tally.score += game.score;
      if (ply.drop !== null) tally.drops.push(ply.drop);
      if (ply.best) tally.bests.set(ply.best, (tally.bests.get(ply.best) ?? 0) + 1);
    }
  }

  const moves: GameMove[] = [];
  const own: OwnMoveReport[] = [];
  const seen = new Set<string>([START]);
  const walk = (position: string, line: string[]) => {
    const reached = visits.get(position) ?? 0;
    const options = [...(tallies.get(position) ?? new Map<string, Tally>()).entries()];
    if (reached < o.minGames || line.length >= o.maxPlies) return;
    const mine = (line.length % 2 === 0) === (color === 'white');
    const picked = mine
      ? options
          .sort((a, b) => b[1].games - a[1].games)
          .slice(0, 1)
          .filter(([, t]) => t.games >= o.minOwnGames)
      : options.filter(([, t]) => t.games >= o.minReplies && t.games / reached >= o.minReplyShare);
    for (const [uci, tally] of picked) {
      moves.push({ position, uci, san: tally.san, own: mine, line });
      if (mine) {
        const drop = tally.drops.length
          ? tally.drops.reduce((sum, d) => sum + d, 0) / tally.drops.length
          : null;
        const verdict = verdictOf(drop);
        const best = mostCommon(tally.bests);
        const bestSan = best && best !== uci && verdict !== 'sound' ? sanOf(position, best) : null;
        own.push({
          position,
          uci,
          san: tally.san,
          line,
          games: tally.games,
          score: tally.score / tally.games,
          drop,
          verdict,
          better: best && bestSan ? { uci: best, san: bestSan } : null,
        });
      }
      const after = positionAfter(position, uci);
      if (seen.has(after)) continue;
      seen.add(after);
      walk(after, [...line, uci]);
    }
  };
  walk(START, []);
  return { moves, own };
}

/** An own move of the saved repertoire that the player's games answer differently. */
export interface RepertoireConflict {
  position: string;
  line: string[];
  saved: { uci: string; san: string };
  played: OwnMoveReport;
}

export interface RebuildPreview {
  conflicts: RepertoireConflict[];
  /** Moves from the games the saved repertoire lacks, outside the conflicting branches. */
  added: number;
}

export function rebuildPreview(
  saved: readonly RepertoireMove[],
  fromGames: GameRepertoire,
): RebuildPreview {
  const savedOwn = new Map(saved.filter((m) => m.own).map((m) => [m.position, m]));
  const known = new Set(saved.map((m) => `${m.position}|${m.uci}`));
  const conflicts: RepertoireConflict[] = [];
  for (const report of fromGames.own) {
    const move = savedOwn.get(report.position);
    if (move && move.uci !== report.uci) {
      conflicts.push({
        position: report.position,
        line: report.line,
        saved: { uci: move.uci, san: move.san },
        played: report,
      });
    }
  }
  // A move under a conflict follows the player's own branch, which the saved one cuts off.
  const under = (line: readonly string[]) =>
    conflicts.some((c) => c.line.length < line.length && c.line.every((u, i) => line[i] === u));
  const added = fromGames.moves.filter(
    (m) =>
      !known.has(`${m.position}|${m.uci}`) &&
      !conflicts.some((c) => c.position === m.position) &&
      !under(m.line),
  ).length;
  return { conflicts, added };
}

/** The caller still drops the saved moves the removals cut off. */
export function rebuildChanges(
  saved: readonly RepertoireMove[],
  fromGames: GameRepertoire,
): { remove: RepertoireMove[]; add: RepertoireMove[] } {
  const played = new Map(fromGames.own.map((r) => [r.position, r.uci]));
  const remove = saved.filter(
    (m) => m.own && played.has(m.position) && played.get(m.position) !== m.uci,
  );
  const known = new Set(saved.map((m) => `${m.position}|${m.uci}`));
  const add = fromGames.moves
    .filter((m) => !known.has(`${m.position}|${m.uci}`))
    .map(({ line: _line, ...move }) => move);
  return { remove, add };
}

/** GET /repertoire/:color/from-games: the repertoire the games show and what a rebuild changes. */
export interface FromGamesView {
  games: number;
  own: OwnMoveReport[];
  preview: RebuildPreview;
}

export interface HabitFix {
  position: string;
  line: string[];
  habit: { uci: string; san: string };
  fix: { uci: string; san: string };
}

export type FixStatus = 'new' | 'improving' | 'fixed';

export interface FixProgress {
  reached: number;
  fixPlayed: number;
  habitPlayed: number;
  streak: number;
  status: FixStatus;
}

export const FIX_STREAK = 3;

export const habitFixes = (own: readonly OwnMoveReport[]): HabitFix[] =>
  own.flatMap((r) =>
    r.verdict === 'problem' && r.better
      ? [{ position: r.position, line: r.line, habit: { uci: r.uci, san: r.san }, fix: r.better }]
      : [],
  );

export function fixProgress(
  fix: Pick<HabitFix, 'position' | 'habit' | 'fix'>,
  since: Date,
  games: readonly OpeningGame[],
): FixProgress {
  const progress = { reached: 0, fixPlayed: 0, habitPlayed: 0, streak: 0 };
  const later = games
    .filter((g) => g.playedAt > since)
    .sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime());
  for (const game of later) {
    const ply = game.plies.find((p) => p.position === fix.position);
    if (!ply) continue;
    progress.reached += 1;
    if (ply.uci === fix.fix.uci) {
      progress.fixPlayed += 1;
      progress.streak += 1;
    } else {
      if (ply.uci === fix.habit.uci) progress.habitPlayed += 1;
      progress.streak = 0;
    }
  }
  const status: FixStatus =
    progress.streak >= FIX_STREAK ? 'fixed' : progress.streak > 0 ? 'improving' : 'new';
  return { ...progress, status };
}

/** POST /repertoire/:color/from-games */
export interface RebuildResult {
  replaced: number;
  added: number;
  fixes: number;
}

export interface HabitFixView extends HabitFix {
  /** When the fix was saved: only games played after it count. */
  since: string;
  progress: FixProgress;
  drill: CardStatus;
}

/** GET /repertoire/:color/fixes */
export interface FixesView {
  fixes: HabitFixView[];
}

/** The engine's best line after a fix, or a reply people at the player's level play to it. */
export interface FixLine {
  kind: 'engine' | 'played';
  /** From the habit's position, starting with the fix. */
  uci: string[];
  san: string[];
  /** For a played reply: its games and share among the replies to the fix. */
  games: number | null;
  share: number | null;
  /** The coach's explanation; null when the coach is unavailable. */
  text: string | null;
}

/** GET /repertoire/:color/fixes/lines */
export interface FixLinesView {
  /** The habit's position, with move counters. */
  fen: string;
  lines: FixLine[];
}
