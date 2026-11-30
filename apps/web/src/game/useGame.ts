import {
  gameStatus,
  isPromotionMove,
  legalDests,
  replay,
  resultOf,
  sideOf,
  type PlayedMove,
} from '@sparring/shared';
import { Chess, type Square } from 'chess.js';
import { useMemo, useReducer } from 'react';
import { gameReducer, initialGameState } from './gameState.js';

export function useGame(startFen?: string) {
  const [state, dispatch] = useReducer(gameReducer, startFen, initialGameState);

  const derived = useMemo(() => {
    const { chess, moves } = replay(state.startFen, state.moves);
    const status = gameStatus(chess);
    const ply = state.viewPly ?? moves.length;
    const shown: PlayedMove | undefined = moves[ply - 1];
    const fen = shown?.fenAfter ?? state.startFen;
    const shownChess = state.viewPly === null ? chess : new Chess(fen);
    return {
      moves,
      status,
      result: resultOf(status),
      turn: sideOf(shownChess.turn()),
      dests: legalDests(chess),
      inCheck: shownChess.inCheck(),
      ply,
      isLive: state.viewPly === null,
      fen,
      lastMove: shown ? ([shown.from, shown.to] as const) : undefined,
      isPromotion: (from: string, to: string) =>
        isPromotionMove(chess, from as Square, to as Square),
      pgn: (headers: Record<string, string>) => {
        for (const [key, value] of Object.entries(headers)) chess.setHeader(key, value);
        chess.setHeader('Result', resultOf(status));
        return chess.pgn();
      },
    };
  }, [state]);

  return { ...derived, dispatch };
}

export type Game = ReturnType<typeof useGame>;
