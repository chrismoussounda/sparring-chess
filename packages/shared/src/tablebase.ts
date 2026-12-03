import { z } from 'zod';
import { isValidFen } from './chess/game.js';

/** Lichess's tablebase serves up to 7 pieces; the local Syzygy files stop at 5. */
export const TABLEBASE_MAX_PIECES = 7;
export const LOCAL_TABLEBASE_MAX_PIECES = 5;

/**
 * The result with perfect play for one side. A cursed win is won on the board but drawn by the
 * 50-move rule, a blessed loss the other way round; the `maybe` results come from tables that
 * cannot tell whether the 50-move rule interferes.
 */
export const TABLEBASE_CATEGORIES = [
  'win',
  'maybe-win',
  'cursed-win',
  'draw',
  'unknown',
  'blessed-loss',
  'maybe-loss',
  'loss',
] as const;
export type TablebaseCategory = (typeof TABLEBASE_CATEGORIES)[number];

export type TablebaseOutcome = 'win' | 'draw' | 'loss';

export interface TablebaseMove {
  uci: string;
  san: string;
  /** The result for the side that plays this move. */
  category: TablebaseCategory;
  /** Plies to the next capture or pawn move, from the mover's side; null when unknown. */
  dtz: number | null;
  /** Plies to mate, from the mover's side; null when unknown. */
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
}

export interface TablebasePosition {
  /** The result for the side to move. */
  category: TablebaseCategory;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  /** Best first for the side to move. */
  moves: TablebaseMove[];
  source: 'lichess' | 'local';
}

const INVERSE: Record<TablebaseCategory, TablebaseCategory> = {
  win: 'loss',
  'maybe-win': 'maybe-loss',
  'cursed-win': 'blessed-loss',
  draw: 'draw',
  unknown: 'unknown',
  'blessed-loss': 'cursed-win',
  'maybe-loss': 'maybe-win',
  loss: 'win',
};

export function invertCategory(category: TablebaseCategory): TablebaseCategory {
  return INVERSE[category];
}

/** What the result means over the board, where the 50-move rule applies. */
export function tablebaseOutcome(category: TablebaseCategory): TablebaseOutcome {
  if (category === 'win' || category === 'maybe-win') return 'win';
  if (category === 'loss' || category === 'maybe-loss') return 'loss';
  return 'draw';
}

const RANK: Record<TablebaseCategory, number> = {
  win: 7,
  'maybe-win': 6,
  'cursed-win': 5,
  draw: 4,
  unknown: 3,
  'blessed-loss': 2,
  'maybe-loss': 1,
  loss: 0,
};

export function pieceCount(fen: string): number {
  return (fen.split(' ')[0] ?? '').replace(/[^a-z]/gi, '').length;
}

/**
 * The reply a perfect defender or attacker plays: the best result first, then the fastest mate
 * when winning and the longest resistance when losing, a queen before an equal underpromotion.
 * Draws otherwise keep the tablebase's own order.
 */
export function bestTablebaseMove(position: TablebasePosition): TablebaseMove | null {
  let best: TablebaseMove | null = null;
  for (const move of position.moves) {
    if (!best || compareMoves(move, best) < 0) best = move;
  }
  return best;
}

const underpromotes = (move: TablebaseMove) => move.uci.length === 5 && !move.uci.endsWith('q');

function compareMoves(a: TablebaseMove, b: TablebaseMove): number {
  if (a.checkmate !== b.checkmate) return a.checkmate ? -1 : 1;
  const rank = RANK[b.category] - RANK[a.category];
  if (rank !== 0) return rank;
  const outcome = tablebaseOutcome(a.category);
  const distance = (m: TablebaseMove) => Math.abs(m.dtm ?? m.dtz ?? 0);
  const closer =
    outcome === 'draw'
      ? 0
      : outcome === 'win'
        ? distance(a) - distance(b)
        : distance(b) - distance(a);
  // The local files give no distance outside mates, so a rook promotion can tie with the queen.
  return closer || Number(underpromotes(a)) - Number(underpromotes(b));
}

export const tablebaseQuerySchema = z.object({
  fen: z
    .string()
    .refine(isValidFen, 'invalid FEN')
    .refine((fen) => pieceCount(fen) <= TABLEBASE_MAX_PIECES, 'too many pieces'),
});
