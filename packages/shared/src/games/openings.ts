import { Chess, DEFAULT_POSITION } from 'chess.js';
import { parseUci, positionKey } from '../chess/game.js';
import table from './openings.json' with { type: 'json' };

const BOOK: Record<string, string[] | undefined> = table;

// As Lichess (scalachess OpeningDb.search): the deepest known position in the first 40 plies,
// while at least 20 pieces are left.
const MAX_PLIES = 40;
const MIN_PIECES = 20;

export interface NamedOpening {
  eco: string;
  name: string;
}

export function openingOf(startFen: string, uciMoves: readonly string[]): NamedOpening | null {
  if (positionKey(startFen) !== positionKey(DEFAULT_POSITION)) return null;
  const chess = new Chess();
  let found: NamedOpening | null = null;
  for (const uci of uciMoves.slice(0, MAX_PLIES)) {
    try {
      chess.move(parseUci(uci));
    } catch {
      break;
    }
    if (chess.board().flat().filter(Boolean).length < MIN_PIECES) break;
    const entry = BOOK[positionKey(chess.fen())];
    if (entry) found = { eco: entry[0]!, name: entry[1]! };
  }
  return found;
}
