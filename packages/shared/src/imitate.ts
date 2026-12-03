import { Chess, type PieceSymbol } from 'chess.js';
import { parseUci } from './chess/game.js';
import { phaseOf } from './chess/structure.js';
import type { ScoutStyle } from './scoutStyle.js';

/** A move played only once in their games is chance, not part of their repertoire. */
export const IMITATE_MIN_GAMES = 2;

export interface TreeMove {
  uci: string;
  white: number;
  draws: number;
  black: number;
}

/** One of the scouted player's own moves from their games, as often as they played it; null off their book. */
export function pickTreeMove(moves: readonly TreeMove[], random: () => number): string | null {
  const pool = moves
    .map((move) => ({ uci: move.uci, games: move.white + move.draws + move.black }))
    .filter((move) => move.games >= IMITATE_MIN_GAMES);
  const total = pool.reduce((sum, move) => sum + move.games, 0);
  let roll = random() * total;
  for (const move of pool) {
    roll -= move.games;
    if (roll < 0) return move.uci;
  }
  return pool.at(-1)?.uci ?? null;
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Leans a human policy toward the scouted player's habits: captures and checks by their
 * aggression, captures of an equal piece that can be taken back by their trade tendency.
 */
export function styleBias(
  policy: Record<string, number>,
  fen: string,
  style: Pick<ScoutStyle, 'aggression' | 'tradeTendency'>,
): Record<string, number> {
  const weighted: [string, number][] = [];
  for (const [uci, p] of Object.entries(policy)) {
    let factor = 1;
    try {
      const chess = new Chess(fen);
      const move = chess.move(parseUci(uci));
      if (move.captured || /[+#]$/.test(move.san)) factor *= 1 + style.aggression;
      if (
        move.captured &&
        move.captured !== 'p' &&
        VALUE[move.captured] === VALUE[move.piece] &&
        chess.isAttacked(move.to, chess.turn())
      ) {
        factor *= 1 + style.tradeTendency;
      }
    } catch {
      factor = 0;
    }
    weighted.push([uci, p * factor]);
  }
  const total = weighted.reduce((sum, [, p]) => sum + p, 0);
  if (total <= 0) return { ...policy };
  return Object.fromEntries(weighted.map(([uci, p]) => [uci, p / total]));
}

/** Their usual think time for a move in this phase, from their clocks; null without clock habits. */
export function imitateThinkTime(
  clock: ScoutStyle['clock'],
  fen: string,
  ply: number,
  baseMs: number,
  random: () => number,
): number | null {
  if (!clock || baseMs <= 0) return null;
  const share = clock.moveShare[phaseOf(fen, ply)];
  if (!(share > 0)) return null;
  return Math.round(share * baseMs * (0.6 + random() * 0.8));
}
