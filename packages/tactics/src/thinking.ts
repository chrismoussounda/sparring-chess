import { Chess, type Square as ChessSquare } from 'chess.js';
import { Board, opposite, squareName } from './board.js';
import { moveFacts, positionFacts } from './facts.js';

export interface RoutineAnswers {
  /** The player's pieces the opponent's last move started to attack or left in a bad spot. */
  change: string[];
  /** Checks, captures and threats, in SAN, for the player and for the opponent. */
  forcing: { mine: string[]; theirs: string[] };
  /** The player's loose or hanging pieces. */
  loose: string[];
  /** The player's pieces with the fewest legal moves (kings and pawns left out). */
  worst: string[];
  /** Every piece the player can name as the worst. */
  pieces: string[];
}

const unique = (moves: string[][]) => [...new Set(moves.flat())];

/** The answers to the routine's checkable steps; `fen` has the player to move. */
export function routineAnswers(
  fen: string,
  last: { fen: string; uci: string } | null = null,
): RoutineAnswers {
  const facts = positionFacts(fen);
  const me = facts.turn;
  const changed = last ? moveFacts(last.fen, last.uci) : null;
  const change = changed
    ? [
        ...new Set(
          [...changed.attacks, ...changed.createdTargets]
            .filter((p) => p.color === me)
            .map((p) => p.square),
        ),
      ]
    : [];
  const theirs = (() => {
    if (facts.inCheck) return [];
    const flipped = passTurn(fen);
    if (!flipped) return [];
    const them = positionFacts(flipped);
    return unique([them.checks, them.captures, them.threats]);
  })();
  const loose = [
    ...new Set(
      [...facts.hanging, ...facts.loose].filter((p) => p.color === me).map((p) => p.square),
    ),
  ];

  const chess = new Chess(fen);
  const mobility = new Map<string, number>();
  for (const [square, piece] of Board.fromFen(fen).pieceMap()) {
    if (piece.color !== me || piece.type === 'k' || piece.type === 'p') continue;
    const name = squareName(square) as ChessSquare;
    mobility.set(name, chess.moves({ square: name }).length);
  }
  const fewest = Math.min(...mobility.values());
  return {
    change,
    forcing: { mine: unique([facts.checks, facts.captures, facts.threats]), theirs },
    loose,
    worst: [...mobility].filter(([, n]) => n === fewest).map(([s]) => s),
    pieces: [...mobility.keys()],
  };
}

/** The same position with the other side to move, or null when that is not a legal position. */
export function passTurn(fen: string): string | null {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flipped = parts.join(' ');
  try {
    new Chess(flipped);
    return Board.fromFen(flipped).turn === opposite(Board.fromFen(fen).turn) ? flipped : null;
  } catch {
    return null;
  }
}
