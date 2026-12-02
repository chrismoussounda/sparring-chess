import { Chess, DEFAULT_POSITION } from 'chess.js';
import { parseUci, positionKey } from '../chess/game.js';
import { parsePgn } from './record.js';

/** Deep enough for any repertoire line; later moves are no longer opening theory. */
export const INDEXED_PLIES = 40;

export interface GamePosition {
  /** 1 for White's first move: the move played from this position. */
  ply: number;
  position: string;
  uci: string;
  san: string;
}

/** The positions before each opening move, keyed without move counters; empty for games from a set-up position. */
export function openingPositions(pgn: string, plies = INDEXED_PLIES): GamePosition[] {
  const parsed = parsePgn(pgn);
  if (!parsed || parsed.startFen !== DEFAULT_POSITION) return [];
  const chess = new Chess();
  return parsed.moves.slice(0, plies).map((uci, index) => {
    const position = positionKey(chess.fen());
    const move = chess.move(parseUci(uci));
    return { ply: index + 1, position, uci, san: move.san };
  });
}
