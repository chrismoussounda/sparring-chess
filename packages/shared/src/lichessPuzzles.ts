import { Chess } from 'chess.js';
import { parseUci } from './chess/game.js';
import type { PuzzleGoal } from './puzzles.js';
import type { Weakness } from './profile.js';

/** The Lichess puzzle themes a player can train on, as the theme picker groups them. */
export const PUZZLE_THEME_GROUPS = {
  tactics: [
    'fork',
    'pin',
    'skewer',
    'discoveredAttack',
    'discoveredCheck',
    'doubleCheck',
    'hangingPiece',
    'trappedPiece',
    'sacrifice',
    'deflection',
    'attraction',
    'clearance',
    'interference',
    'intermezzo',
    'capturingDefender',
    'xRayAttack',
    'quietMove',
    'defensiveMove',
    'zugzwang',
    'exposedKing',
    'kingsideAttack',
    'queensideAttack',
    'attackingF2F7',
    'advancedPawn',
    'promotion',
    'underPromotion',
    'enPassant',
    'castling',
  ],
  mates: [
    'mateIn1',
    'mateIn2',
    'mateIn3',
    'mateIn4',
    'mateIn5',
    'backRankMate',
    'smotheredMate',
    'hookMate',
    'anastasiaMate',
    'arabianMate',
    'bodenMate',
    'dovetailMate',
    'doubleBishopMate',
    'epauletteMate',
    'operaMate',
    'pillsburysMate',
    'cornerMate',
    'triangleMate',
  ],
  endgames: [
    'pawnEndgame',
    'rookEndgame',
    'bishopEndgame',
    'knightEndgame',
    'queenEndgame',
    'queenRookEndgame',
  ],
  phases: ['opening', 'middlegame', 'endgame'],
} as const;

export type PuzzleThemeGroup = keyof typeof PUZZLE_THEME_GROUPS;
export type PuzzleTheme = (typeof PUZZLE_THEME_GROUPS)[PuzzleThemeGroup][number];

export const PUZZLE_THEMES: readonly PuzzleTheme[] = Object.values(PUZZLE_THEME_GROUPS).flat();

const themeSet: ReadonlySet<string> = new Set(PUZZLE_THEMES);
export const isPuzzleTheme = (value: unknown): value is PuzzleTheme =>
  typeof value === 'string' && themeSet.has(value);

/** New Lichess puzzles are picked within this many points of the player's puzzle rating. */
export const PUZZLE_RATING_WINDOW = 150;

export interface PuzzleRating {
  rating: number;
  deviation: number;
  volatility: number;
  games: number;
}

const SCALE = 173.7178;
const VOLATILITY = 0.06;
// Lichess's bounds for the rating deviation.
const MIN_DEVIATION = 45;
const MAX_DEVIATION = 350;

/**
 * The first puzzle rating: the player's game rating on the Lichess scale when known, with less
 * doubt than a blank start, or Lichess's default.
 */
export function initialPuzzleRating(lichessRating: number | null): PuzzleRating {
  return lichessRating === null
    ? { rating: 1500, deviation: MAX_DEVIATION, volatility: VOLATILITY, games: 0 }
    : { rating: Math.round(lichessRating), deviation: 250, volatility: VOLATILITY, games: 0 };
}

/**
 * Glicko-2 for one game against the puzzle, keeping the volatility fixed (the full update only
 * pays off over rating periods of many games). The puzzle's own rating does not move: Lichess
 * rates it from millions of plays.
 */
export function ratePuzzle(
  player: PuzzleRating,
  puzzle: { rating: number; deviation: number },
  won: boolean,
): PuzzleRating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.deviation / SCALE;
  const muJ = (puzzle.rating - 1500) / SCALE;
  const phiJ = puzzle.deviation / SCALE;
  const g = 1 / Math.sqrt(1 + (3 * phiJ * phiJ) / (Math.PI * Math.PI));
  const expected = 1 / (1 + Math.exp(-g * (mu - muJ)));
  const v = 1 / (g * g * expected * (1 - expected));
  const before = Math.sqrt(phi * phi + player.volatility * player.volatility);
  const after = 1 / Math.sqrt(1 / (before * before) + 1 / v);
  const rating = 1500 + SCALE * (mu + after * after * g * ((won ? 1 : 0) - expected));
  const deviation = Math.min(MAX_DEVIATION, Math.max(MIN_DEVIATION, SCALE * after));
  return { rating, deviation, volatility: player.volatility, games: player.games + 1 };
}

export interface ThemeWeight {
  theme: PuzzleTheme;
  weight: number;
}

/** The profile's ideas and endgames that are Lichess themes, weighted by what they cost per game. */
export function themeWeights(weaknesses: readonly Weakness[]): ThemeWeight[] {
  return weaknesses.flatMap((w) =>
    (w.kind === 'idea' || w.kind === 'endgame') && isPuzzleTheme(w.key) && w.cost > 0
      ? [{ theme: w.key, weight: w.cost }]
      : [],
  );
}

/** A theme drawn in proportion to its weight; null when there is none. */
export function pickTheme(
  weights: readonly ThemeWeight[],
  random: () => number = Math.random,
): PuzzleTheme | null {
  const total = weights.reduce((sum, w) => sum + w.weight, 0);
  if (total <= 0) return null;
  let left = random() * total;
  for (const w of weights) {
    left -= w.weight;
    if (left < 0) return w.theme;
  }
  return weights[weights.length - 1]!.theme;
}

/** Like Lichess, a puzzle only names its goal when it is a mate in a known number of moves. */
export function lichessGoal(
  themes: readonly string[],
): { goal: PuzzleGoal; mateIn: number } | null {
  for (const theme of themes) {
    const mateIn = /^mateIn(\d)$/.exec(theme);
    if (mateIn) return { goal: 'mate', mateIn: Number(mateIn[1]) };
  }
  return null;
}

/** A Lichess puzzle starts before the opponent's move: play it, so the player starts on their turn. */
export function lichessStart(fen: string, moves: readonly string[]) {
  const [first, ...line] = moves;
  const chess = new Chess(fen);
  chess.move(parseUci(first!));
  return { fen: chess.fen(), lastMove: first!, line };
}
