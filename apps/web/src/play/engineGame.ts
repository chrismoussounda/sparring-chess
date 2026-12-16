import {
  sideOf,
  type AdaptiveView,
  type BadgeView,
  type BlunderExplain,
  type Clocks,
  type CoachMessage,
  type MoveReview,
  type MoveWarning,
  type ErrorCode,
  type GameOver,
  type GameSnapshot,
  type GuideQuestion,
  type OpportunityView,
  type RevengeView,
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
  /** Grades of the player's moves, by ply. */
  reviews: Record<number, MoveReview>;
  comments: CoachMessage[];
  /** Chances the opponent handed the player, in order. */
  opportunities: OpportunityView[];
  /** Coach answers still streaming, by id. */
  drafts: Record<string, Omit<CoachMessage, 'source'>>;
  /** Stockfish is playing in place of Maia. */
  standIn: boolean;
  revenge: RevengeView | null;
  adaptive: { previous: number; level: AdaptiveView } | null;
  badges: BadgeView[];
  /** The game runs in the browser because the server is out of reach. */
  local: boolean;
  /** The socket failed to open since it was last open. */
  unreachable: boolean;
  /** A move sent for the beginner coach to check, with the clocks from before it. */
  asked: { uci: string; clocks: Clocks; clocksAt: number } | null;
  /** The coach held the move back: the player plays it anyway or takes it back. */
  warning: MoveWarning | null;
  /** A guided question before the player's move at `ply`, until they move. */
  guide: GuideAsk | null;
  /** Why the blunder being taken back lost, replayed on the board before the undo shows. */
  explain: ExplainView | null;
  /** Why the player says they chose their next move, sent with it. */
  reason: string;
}

export interface ExplainView extends BlunderExplain {
  /** The moves before the blunder. */
  before: string[];
}

export interface GuideAsk {
  ply: number;
  question: GuideQuestion;
  answered: boolean | null;
}

export type EngineGameAction =
  | { type: 'server'; message: ServerMessage; at: number }
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'local'; local: boolean }
  | { type: 'starting' }
  | { type: 'move'; uci: string; at: number; ask?: boolean }
  | { type: 'warning.dismiss' }
  | { type: 'reason'; text: string }
  | { type: 'guide.answer'; correct: boolean }
  | { type: 'guide.skip' }
  | { type: 'explain.done' }
  | { type: 'takeback' }
  | { type: 'draw.offer' }
  | { type: 'view'; ply: number | null }
  | { type: 'ask'; id: string; question: string }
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
  adaptive: null,
  badges: [],
  viewPly: null,
  reviews: {},
  opportunities: [],
  comments: [],
  drafts: {},
  standIn: false,
  revenge: null,
  local: false,
  unreachable: false,
  asked: null,
  warning: null,
  guide: null,
  explain: null,
  reason: '',
};

const noRevenge: RevengeView = { target: null, pause: null, result: null, left: null };

/** A move or a takeback ends the pause; the result stays, since the game already counted it. */
const unpause = (revenge: RevengeView | null) => revenge && { ...revenge, pause: null };

/** A takeback before the ply that left the target puts the game back in reach of it. */
const takenBack = (revenge: RevengeView | null, plies: number) =>
  revenge && {
    ...revenge,
    pause: null,
    left: revenge.left !== null && revenge.left > plies ? null : revenge.left,
  };

/** Keeps the coach's work on the moves still on the board. */
function pruneCoach(state: EngineGameState, plies: number) {
  const keep = (ply: number | null) => ply === null || ply <= plies;
  return {
    reviews: Object.fromEntries(Object.entries(state.reviews).filter(([ply]) => keep(Number(ply)))),
    comments: state.comments.filter((c) => keep(c.ply)),
    drafts: Object.fromEntries(Object.entries(state.drafts).filter(([, d]) => keep(d.ply))),
  };
}

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

export function clockTime(clocks: Clocks, clocksAt: number, side: Side, now: number): number {
  if (!clocks) return 0;
  const elapsed = clocks.running === side ? Math.max(0, now - clocksAt) : 0;
  return Math.max(0, clocks[side] - elapsed);
}

/** How many moves the player has made since the game's setup moves. */
export function playedSpan(game: GameSnapshot, moves: readonly string[]) {
  const startTurn = sideOf(new Chess(game.startFen).turn());
  return {
    from: game.setupPlies,
    plies: moves.length - game.setupPlies,
    first: game.setupPlies % 2 === 0 ? startTurn : other(startTurn),
  };
}

export function playerMoveCount(game: GameSnapshot, moves: readonly string[]): number {
  const startTurn = sideOf(new Chess(game.startFen).turn());
  let count = 0;
  for (let i = game.setupPlies; i < moves.length; i++) {
    if ((i % 2 === 0 ? startTurn : other(startTurn)) === game.color) count++;
  }
  return count;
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
        opportunities: game.opportunities,
        starting: false,
        takebackPending: false,
        drawPending: false,
        drawDeclined: false,
        error: null,
        viewPly: null,
        reviews: Object.fromEntries(game.reviews.map((r) => [r.ply, r])),
        comments: game.comments,
        drafts: {},
        standIn: game.standIn ?? false,
        revenge: game.revenge,
        adaptive: null,
        badges: [],
        asked: null,
        warning: null,
        guide: null,
        explain: null,
        reason: state.game?.gameId === game.gameId ? state.reason : '',
      };
    }
    case 'move.ack':
      return { ...state, clocks: message.clocks, clocksAt: at, asked: null, reason: '' };
    case 'move.warning': {
      const { asked } = state;
      if (asked?.uci !== message.warning.uci || state.moves.at(-1) !== asked.uci) return state;
      return {
        ...state,
        moves: state.moves.slice(0, -1),
        clocks: asked.clocks,
        clocksAt: asked.clocksAt,
        asked: null,
        warning: message.warning,
        ...pruneCoach(state, state.moves.length - 1),
      };
    }
    case 'engine.move':
      return {
        ...state,
        moves: [...state.moves, message.uci],
        clocks: message.clocks,
        clocksAt: at,
        drawDeclined: false,
        viewPly: null,
        standIn: message.standIn ?? false,
      };
    case 'takeback.done':
      return {
        ...state,
        moves: message.moves,
        clocks: message.clocks,
        clocksAt: at,
        takebackPending: false,
        viewPly: null,
        guide: null,
        revenge: takenBack(state.revenge, message.moves.length),
        ...pruneCoach(state, message.moves.length),
        opportunities: state.opportunities
          .filter((o) => o.ply <= message.moves.length)
          .map((o) => (o.ply === message.moves.length ? { ...o, taken: null } : o)),
      };
    case 'blunder.explain':
      return {
        ...state,
        explain: { ...message.explain, before: state.moves.slice(0, message.explain.ply) },
      };
    case 'guide.question':
      if (message.ply !== state.moves.length || state.over) return state;
      return { ...state, guide: { ply: message.ply, question: message.question, answered: null } };
    case 'opportunity.offered':
      return { ...state, opportunities: [...state.opportunities, message.opportunity] };
    case 'opportunity.result':
      return {
        ...state,
        opportunities: state.opportunities.map((o) =>
          o.ply === message.ply ? { ...o, taken: message.taken } : o,
        ),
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
        asked: null,
        warning: null,
        guide: null,
        explain: null,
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
      return { ...state, reviews: { ...state.reviews, [message.review.ply]: message.review } };
    case 'coach.delta': {
      const { id, ply, question } = message;
      const text = (state.drafts[id]?.text ?? '') + message.text;
      return { ...state, drafts: { ...state.drafts, [id]: { id, ply, question, text } } };
    }
    case 'coach.done': {
      const drafts = { ...state.drafts };
      delete drafts[message.message.id];
      return {
        ...state,
        drafts,
        comments: [...state.comments.filter((c) => c.id !== message.message.id), message.message],
      };
    }
    case 'revenge.target':
      return { ...state, revenge: { ...(state.revenge ?? noRevenge), target: message.target } };
    case 'revenge.pause':
      return {
        ...state,
        revenge: { ...(state.revenge ?? noRevenge), pause: message.pause },
        clocks: message.clocks,
        clocksAt: at,
      };
    case 'revenge.result':
      return { ...state, revenge: { ...(state.revenge ?? noRevenge), result: message.result } };
    case 'revenge.left':
      return { ...state, revenge: { ...(state.revenge ?? noRevenge), left: message.ply } };
    case 'adaptive.level':
      return { ...state, adaptive: { previous: message.previous, level: message.level } };
    case 'badges':
      return { ...state, badges: [...state.badges, ...message.badges] };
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
      return {
        ...state,
        connection: action.status,
        unreachable:
          action.status === 'open' ? false : action.status === 'closed' || state.unreachable,
      };
    case 'local':
      return { ...state, local: action.local };
    case 'starting':
      return { ...state, starting: true, error: null };
    case 'move': {
      const { game, clocks } = state;
      if (!game) return state;
      const moves = [...state.moves, action.uci];
      let nextClocks = clocks;
      if (clocks && game.timeControl) {
        const remaining = clockTime(clocks, state.clocksAt, game.color, action.at);
        // A paused clock does not run, but the move still earns its increment once clocks started.
        const started = state.moves.length - game.setupPlies >= 2;
        const earns = clocks.running === game.color || (state.revenge?.pause != null && started);
        nextClocks = {
          ...clocks,
          [game.color]: earns ? remaining + game.timeControl.incrementMs : remaining,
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
        revenge: unpause(state.revenge),
        asked: action.ask ? { uci: action.uci, clocks, clocksAt: state.clocksAt } : null,
        warning: null,
        guide: null,
        explain: null,
        // Kept while the coach may hold the move back, for when the player plays it anyway.
        reason: action.ask ? state.reason : '',
      };
    }
    case 'warning.dismiss':
      return { ...state, warning: null };
    case 'reason':
      return { ...state, reason: action.text };
    case 'guide.answer':
      return state.guide && state.guide.answered === null
        ? { ...state, guide: { ...state.guide, answered: action.correct } }
        : state;
    case 'guide.skip':
      return { ...state, guide: null };
    case 'explain.done':
      return { ...state, explain: null };
    case 'takeback':
      return { ...state, takebackPending: true, warning: null };
    case 'draw.offer':
      return { ...state, drawPending: true, drawDeclined: false };
    case 'view': {
      const last = state.moves.length;
      const ply = action.ply === null ? null : Math.max(0, Math.min(action.ply, last));
      return { ...state, viewPly: ply === last ? null : ply };
    }
    case 'ask':
      return {
        ...state,
        drafts: {
          ...state.drafts,
          [action.id]: { id: action.id, ply: null, question: action.question, text: '' },
        },
      };
    case 'forget':
      return {
        ...initialEngineGame,
        connection: state.connection,
        unreachable: state.unreachable,
      };
  }
}
