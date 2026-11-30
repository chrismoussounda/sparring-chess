import {
  gameStatus,
  isPromotionMove,
  legalDests,
  replay,
  sideOf,
  type PlayedMove,
} from '@sparring/shared';
import { Chess, type Square } from 'chess.js';

/** Board state for a move list, showing `viewPly` (null = the latest move). */
export function deriveGame(startFen: string, uciMoves: readonly string[], viewPly: number | null) {
  const { chess, moves } = replay(startFen, uciMoves);
  const status = gameStatus(chess);
  const ply = viewPly ?? moves.length;
  const shown: PlayedMove | undefined = moves[ply - 1];
  const fen = shown?.fenAfter ?? startFen;
  const shownChess = viewPly === null ? chess : new Chess(fen);
  return {
    chess,
    moves,
    status,
    turn: sideOf(chess.turn()),
    shownTurn: sideOf(shownChess.turn()),
    dests: legalDests(chess),
    inCheck: shownChess.inCheck(),
    ply,
    isLive: viewPly === null,
    fen,
    lastMove: shown ? ([shown.from, shown.to] as const) : undefined,
    isPromotion: (from: string, to: string) => isPromotionMove(chess, from as Square, to as Square),
  };
}

export type DerivedGame = ReturnType<typeof deriveGame>;

export function buildPgn(chess: Chess, headers: Record<string, string>, result: string): string {
  const pgnChess = new Chess();
  pgnChess.loadPgn(chess.pgn());
  for (const [key, value] of Object.entries(headers)) pgnChess.setHeader(key, value);
  pgnChess.setHeader('Result', result);
  return pgnChess.pgn();
}

export const pgnDate = (date = new Date()) => date.toISOString().slice(0, 10).replaceAll('-', '.');
