import { Chess, DEFAULT_POSITION } from 'chess.js';
import { parsePgn, type Node, type PgnNodeData } from 'chessops/pgn';
import { z } from 'zod';
import { parseUci, positionKey } from './chess/game.js';
import { gamesIn, type ExplorerPosition } from './explorer.js';

export const REPERTOIRE_COLORS = ['white', 'black'] as const;
export type RepertoireColor = (typeof REPERTOIRE_COLORS)[number];

/** Share of games reaching a line before the builder asks to prepare it: about 1 game in 100. */
export const DEFAULT_MIN_SHARE = 0.01;
export const MAX_REPERTOIRE_PLIES = 40;
export const MAX_REPERTOIRE_PGN_BYTES = 512 * 1024;
const MAX_IMPORTED_MOVES = 5000;

export interface RepertoireMove {
  position: string;
  uci: string;
  san: string;
  /** The repertoire's own move, as opposed to an opponent reply it prepares for. */
  own: boolean;
}

export interface RepertoireView {
  color: RepertoireColor;
  moves: RepertoireMove[];
}

const uciSchema = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
const colorSchema = z.enum(REPERTOIRE_COLORS);

export const repertoireColorParamsSchema = z.object({ color: colorSchema });

export const repertoireLineSchema = z.object({
  moves: z.array(uciSchema).min(1).max(MAX_REPERTOIRE_PLIES),
  replace: z.boolean().default(false),
});

export const repertoireRemoveSchema = z.object({ position: z.string().min(1), uci: uciSchema });

export const repertoireImportSchema = z.object({
  pgn: z.string().min(1).max(MAX_REPERTOIRE_PGN_BYTES),
});

export interface RepertoireImportResponse {
  added: number;
  /** Own moves skipped because the repertoire already plays another move there. */
  conflicts: number;
}

const sideToMove = (position: string): RepertoireColor =>
  position.split(' ')[1] === 'w' ? 'white' : 'black';

export const isOwnPosition = (position: string, color: RepertoireColor) =>
  sideToMove(position) === color;

/** The moves of a line played from the start; null when a move is illegal. */
export function lineMoves(
  color: RepertoireColor,
  ucis: readonly string[],
): RepertoireMove[] | null {
  const chess = new Chess();
  const moves: RepertoireMove[] = [];
  for (const uci of ucis) {
    const position = positionKey(chess.fen());
    try {
      const move = chess.move(parseUci(uci));
      moves.push({ position, uci, san: move.san, own: isOwnPosition(position, color) });
    } catch {
      return null;
    }
  }
  return moves;
}

/** Every move of every variation in a PGN; games from a set-up position and illegal moves are skipped. */
export function pgnMoves(
  color: RepertoireColor,
  pgn: string,
  maxPlies: number = MAX_REPERTOIRE_PLIES,
): RepertoireMove[] {
  const found = new Map<string, RepertoireMove>();
  const visit = (node: Node<PgnNodeData>, fen: string, ply: number) => {
    if (ply >= maxPlies) return;
    for (const child of node.children) {
      if (found.size >= MAX_IMPORTED_MOVES) return;
      const chess = new Chess(fen);
      const position = positionKey(fen);
      let move;
      try {
        move = chess.move(child.data.san);
      } catch {
        continue;
      }
      const uci = move.from + move.to + (move.promotion ?? '');
      found.set(`${position}|${uci}`, {
        position,
        uci,
        san: move.san,
        own: isOwnPosition(position, color),
      });
      visit(child, chess.fen(), ply + 1);
    }
  };
  for (const game of parsePgn(pgn)) {
    const start = game.headers.get('FEN');
    if (start && positionKey(start) !== positionKey(DEFAULT_POSITION)) continue;
    visit(game.moves, DEFAULT_POSITION, 0);
  }
  return [...found.values()];
}

function byPosition(moves: readonly RepertoireMove[]) {
  const map = new Map<string, RepertoireMove[]>();
  for (const move of moves) map.set(move.position, [...(map.get(move.position) ?? []), move]);
  return map;
}

export const positionAfter = (position: string, uci: string) => {
  const chess = new Chess(`${position} 0 1`);
  chess.move(parseUci(uci));
  return positionKey(chess.fen());
};

/** The moves no line from the start leads to any more, e.g. after a branch was removed. */
export function unreachableMoves(moves: readonly RepertoireMove[]): RepertoireMove[] {
  const children = byPosition(moves);
  const seen = new Set<string>();
  const stack = [positionKey(DEFAULT_POSITION)];
  while (stack.length > 0) {
    const position = stack.pop()!;
    if (seen.has(position)) continue;
    seen.add(position);
    for (const move of children.get(position) ?? []) stack.push(positionAfter(position, move.uci));
  }
  return moves.filter((move) => !seen.has(move.position));
}

export interface CoverageGap {
  /** Moves from the start to the position that needs preparing. */
  line: string[];
  position: string;
  /** `choose`: your move is missing; `reply`: a common opponent move is not prepared. */
  kind: 'choose' | 'reply';
  move: { uci: string; san: string } | null;
  share: number;
}

export interface Coverage {
  /** Share of games that stay in the repertoire until it ends or the line gets rare. */
  covered: number;
  gaps: CoverageGap[];
}

/**
 * Walks the repertoire with explorer frequencies. A line counts while at least `minShare` of
 * games reach it; your own moves keep the whole share, opponent moves split it. A position
 * reached by two lines is walked for each, so both shares count.
 */
export async function repertoireCoverage(
  color: RepertoireColor,
  moves: readonly RepertoireMove[],
  stats: (position: string) => Promise<ExplorerPosition | null>,
  options: { minShare?: number; maxPlies?: number } = {},
): Promise<Coverage> {
  const minShare = options.minShare ?? DEFAULT_MIN_SHARE;
  const maxPlies = options.maxPlies ?? MAX_REPERTOIRE_PLIES;
  const children = byPosition(moves);
  const gaps = new Map<string, CoverageGap>();
  const looked = new Map<string, Promise<ExplorerPosition | null>>();
  const onPath = new Set<string>();
  let lost = 0;

  const gap = (found: CoverageGap) => {
    lost += found.share;
    const key = `${found.position}|${found.move?.uci ?? ''}`;
    const known = gaps.get(key);
    if (known) known.share += found.share;
    else gaps.set(key, found);
  };
  const lookup = (position: string) => {
    if (!looked.has(position)) looked.set(position, stats(position));
    return looked.get(position)!;
  };

  const walk = async (position: string, line: string[], share: number): Promise<void> => {
    if (onPath.has(position) || line.length >= maxPlies) return;
    onPath.add(position);
    try {
      await step(position, line, share);
    } finally {
      onPath.delete(position);
    }
  };
  const step = async (position: string, line: string[], share: number) => {
    const prepared = children.get(position) ?? [];
    if (isOwnPosition(position, color)) {
      const own = prepared.find((move) => move.own);
      if (!own) return gap({ line, position, kind: 'choose', move: null, share });
      return walk(positionAfter(position, own.uci), [...line, own.uci], share);
    }
    const explorer = await lookup(position);
    const total = explorer ? gamesIn(explorer) : 0;
    if (!explorer || total === 0) return;
    for (const reply of explorer.moves) {
      const replyShare = (share * gamesIn(reply)) / total;
      if (replyShare < minShare) continue;
      if (prepared.some((move) => move.uci === reply.uci)) {
        await walk(positionAfter(position, reply.uci), [...line, reply.uci], replyShare);
      } else {
        gap({
          line,
          position,
          kind: 'reply',
          move: { uci: reply.uci, san: reply.san },
          share: replyShare,
        });
      }
    }
  };

  await walk(positionKey(DEFAULT_POSITION), [], 1);
  const sorted = [...gaps.values()].sort((a, b) => b.share - a.share);
  return { covered: Math.max(0, 1 - lost), gaps: sorted };
}
