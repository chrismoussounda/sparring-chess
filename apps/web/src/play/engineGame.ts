import {
  sideOf,
  type Clocks,
  type ErrorCode,
  type GameOver,
  type GameSnapshot,
  type ServerMessage,
  type Side,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { ConnectionStatus } from './socket.js';

export interface EngineGameState {
  connection: ConnectionStatus;
  game: GameSnapshot | null;
  moves: string[];
  clocks: Clocks;
  /** performance.now() when `clocks` was last set; the running clock counts down from there. */
  clocksAt: number;
  over: GameOver | null;
  starting: boolean;
  takebackPending: boolean;
  drawPending: boolean;
  drawDeclined: boolean;
  error: ErrorCode | null;
  viewPly: number | null;
}

export type EngineGameAction =
  | { type: 'server'; message: ServerMessage; at: number }
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'starting' }
  | { type: 'move'; uci: string; at: number }
  | { type: 'takeback' }
  | { type: 'draw.offer' }
  | { type: 'view'; ply: number | null }
  | { type: 'forget' };

export const initialEngineGame: EngineGameState = {
  connection: 'connecting',
  game: null,
  moves: [],
  clocks: null,
  clocksAt: 0,
  over: null,
  starting: false,
  takebackPending: false,
  drawPending: false,
  drawDeclined: false,
  error: null,
  viewPly: null,
};

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

export function clockTime(clocks: Clocks, clocksAt: number, side: Side, now: number): number {
  if (!clocks) return 0;
  const elapsed = clocks.running === side ? Math.max(0, now - clocksAt) : 0;
  return Math.max(0, clocks[side] - elapsed);
}

/** Whether the player has a move of their own that a takeback would undo. */
export function hasPlayerMove(game: GameSnapshot, moves: readonly string[]): boolean {
  const startTurn = sideOf(new Chess(game.startFen).turn());
  for (let i = moves.length - 1; i >= game.setupPlies; i--) {
    if ((i % 2 === 0 ? startTurn : other(startTurn)) === game.color) return true;
  }
  return false;
}

function serverReducer(
  state: EngineGameState,
  message: ServerMessage,
  at: number,
): EngineGameState {
  switch (message.type) {
    case 'game.started': {
      const { game } = message;
      return {
        ...state,
        game,
        moves: game.moves,
        clocks: game.clocks,
        clocksAt: at,
        over: game.over,
        starting: false,
        takebackPending: false,
        drawPending: false,
        drawDeclined: false,
        error: null,
        viewPly: null,
      };
    }
    case 'move.ack':
      return { ...state, clocks: message.clocks, clocksAt: at };
    case 'engine.move':
      return {
        ...state,
        moves: [...state.moves, message.uci],
        clocks: message.clocks,
        clocksAt: at,
        drawDeclined: false,
        viewPly: null,
      };
    case 'takeback.done':
      return {
        ...state,
        moves: message.moves,
        clocks: message.clocks,
        clocksAt: at,
        takebackPending: false,
        viewPly: null,
      };
    case 'draw.declined':
      return { ...state, drawPending: false, drawDeclined: true };
    case 'game.over':
      return {
        ...state,
        over: message.over,
        clocks: message.clocks,
        clocksAt: at,
        drawPending: false,
        takebackPending: false,
      };
    case 'error':
      return {
        ...state,
        error: message.code,
        starting: false,
        takebackPending: false,
        drawPending: false,
      };
    case 'move.review':
    case 'coach.delta':
    case 'coach.done':
      return state;
  }
}

export function engineGameReducer(
  state: EngineGameState,
  action: EngineGameAction,
): EngineGameState {
  switch (action.type) {
    case 'server':
      return serverReducer(state, action.message, action.at);
    case 'connection':
      return { ...state, connection: action.status };
    case 'starting':
      return { ...state, starting: true, error: null };
    case 'move': {
      const { game, clocks } = state;
      if (!game) return state;
      const moves = [...state.moves, action.uci];
      let nextClocks = clocks;
      if (clocks && game.timeControl) {
        const remaining = clockTime(clocks, state.clocksAt, game.color, action.at);
        const running = clocks.running === game.color;
        nextClocks = {
          ...clocks,
          [game.color]: running ? remaining + game.timeControl.incrementMs : remaining,
          running: moves.length - game.setupPlies >= 2 ? other(game.color) : null,
        };
      }
      return {
        ...state,
        moves,
        clocks: nextClocks,
        clocksAt: action.at,
        drawDeclined: false,
        error: null,
        viewPly: null,
      };
    }
    case 'takeback':
      return { ...state, takebackPending: true };
    case 'draw.offer':
      return { ...state, drawPending: true, drawDeclined: false };
    case 'view': {
      const last = state.moves.length;
      const ply = action.ply === null ? null : Math.max(0, Math.min(action.ply, last));
      return { ...state, viewPly: ply === last ? null : ply };
    }
    case 'forget':
      return { ...initialEngineGame, connection: state.connection };
  }
}
