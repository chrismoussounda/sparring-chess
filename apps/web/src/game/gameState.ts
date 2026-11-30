import { START_FEN } from '@sparring/shared';

export interface GameState {
  startFen: string;
  moves: string[];
  /** Ply shown on the board; null follows the latest move. */
  viewPly: number | null;
}

export type GameAction =
  | { type: 'move'; uci: string }
  | { type: 'takeback' }
  | { type: 'reset'; startFen?: string }
  | { type: 'view'; ply: number | null };

export const initialGameState = (startFen = START_FEN): GameState => ({
  startFen,
  moves: [],
  viewPly: null,
});

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'move':
      return { ...state, moves: [...state.moves, action.uci], viewPly: null };
    case 'takeback':
      return { ...state, moves: state.moves.slice(0, -1), viewPly: null };
    case 'reset':
      return initialGameState(action.startFen ?? state.startFen);
    case 'view': {
      const last = state.moves.length;
      const ply = action.ply === null ? null : Math.max(0, Math.min(action.ply, last));
      return { ...state, viewPly: ply === last ? null : ply };
    }
  }
}
