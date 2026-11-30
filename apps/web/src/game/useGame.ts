import { resultOf } from '@sparring/shared';
import { useMemo, useReducer } from 'react';
import { buildPgn, deriveGame } from './derive.js';
import { gameReducer, initialGameState } from './gameState.js';

export function useGame(startFen?: string) {
  const [state, dispatch] = useReducer(gameReducer, startFen, initialGameState);

  const derived = useMemo(() => {
    const game = deriveGame(state.startFen, state.moves, state.viewPly);
    return {
      ...game,
      turn: game.shownTurn,
      result: resultOf(game.status),
      pgn: (headers: Record<string, string>) =>
        buildPgn(game.chess, headers, resultOf(game.status)),
    };
  }, [state]);

  return { ...derived, dispatch };
}

export type Game = ReturnType<typeof useGame>;
