import {
  MAX_SEARCH_MS,
  MAX_UCI_ELO,
  MIN_SEARCH_MS,
  MIN_UCI_ELO,
  START_FEN,
  engineAcceptsDraw,
  engineThinkTime,
  gameStartSchema,
  gameStatus,
  hasMatingMaterial,
  isValidFen,
  parseUci,
  pickWeakMove,
  replay,
  scoreToCp,
  sideOf,
  weakPlayParams,
  type ClientMessage,
  type Clocks,
  type ErrorCode,
  type GameOver,
  type GameSnapshot,
  type GameStart,
  type LocalGameSave,
  type OfflineGame,
  type ServerMessage,
  type Side,
} from '@sparring/shared';
import type { Chess } from 'chess.js';
import type { BrowserEngine } from '../engine/browserEngine.js';
import { clockTime, type EngineGameState } from './engineGame.js';

export const LOCAL_GAME_KEY = 'sparring.localGame';

const DRAW_DEPTH = 12;

export type LocalEngine = Pick<BrowserEngine, 'analyse' | 'stop' | 'terminate'>;

export interface LocalGameDeps {
  engine: LocalEngine;
  send: (message: ServerMessage) => void;
  save: (save: LocalGameSave | null) => void;
  ended: (game: OfflineGame) => void;
  random?: () => number;
  now?: () => number;
}

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

/**
 * A game against Stockfish in the browser, for when the server is out of reach. It speaks the
 * server's protocol, so the page cannot tell the two apart, and it keeps its state on the device
 * so a reload carries on.
 */
export class LocalGame {
  private chess: Chess;
  private moves: string[];
  private clocks: { white: number; black: number } | null;
  private turnStartedAt: number;
  private over: GameOver | null;
  private generation = 0;
  private flagTimer: ReturnType<typeof setTimeout> | undefined;
  private drawPending = false;
  private readonly startTurn: Side;
  private readonly random: () => number;
  private readonly now: () => number;

  private constructor(
    private readonly game: GameSnapshot,
    clocks: LocalGameSave['clocks'],
    turnStartedAt: number,
    private readonly startedAt: string,
    private readonly deps: LocalGameDeps,
  ) {
    this.random = deps.random ?? Math.random;
    this.now = deps.now ?? Date.now;
    this.moves = [...game.moves];
    this.chess = replay(game.startFen, this.moves).chess;
    this.startTurn = sideOf(replay(game.startFen, []).chess.turn());
    this.clocks = clocks && { ...clocks };
    this.turnStartedAt = turnStartedAt;
    this.over = game.over;
  }

  static start(start: GameStart, deps: LocalGameDeps): LocalGame | ErrorCode {
    const parsed = gameStartSchema.safeParse(start);
    if (!parsed.success) return 'bad-message';
    const options = parsed.data;
    if (options.revenge) return 'revenge-unavailable';
    if (options.imitate) return 'imitate-unavailable';
    if (options.mode === 'adaptive') return 'adaptive-unavailable';
    const startFen = options.startFen ?? START_FEN;
    if (!isValidFen(startFen)) return 'invalid-position';
    try {
      replay(startFen, options.moves);
    } catch {
      return 'invalid-position';
    }
    const random = deps.random ?? Math.random;
    const color = options.color === 'random' ? (random() < 0.5 ? 'white' : 'black') : options.color;
    const { timeControl } = options;
    const now = (deps.now ?? Date.now)();
    return new LocalGame(
      {
        gameId: crypto.randomUUID(),
        color,
        rating: options.rating,
        // Maia and the chance search need the server.
        personality: options.personality === 'human' ? 'limited' : options.personality,
        opportunity: 'off',
        opportunities: [],
        timeControl,
        startFen,
        setupPlies: options.moves.length,
        moves: options.moves,
        clocks: null,
        over: null,
        coach: options.coach,
        reviews: [],
        comments: [],
        revenge: null,
        imitate: null,
      },
      timeControl && { white: timeControl.initialMs, black: timeControl.initialMs },
      now,
      new Date(now).toISOString(),
      deps,
    );
  }

  static resume(save: LocalGameSave, deps: LocalGameDeps): LocalGame | null {
    try {
      return new LocalGame(save.game, save.clocks, save.turnStartedAt, save.startedAt, deps);
    } catch {
      return null;
    }
  }

  get id() {
    return this.game.gameId;
  }

  /** Announces the game and lets the engine move if it is its turn. */
  attach() {
    this.persist();
    this.deps.send({ type: 'game.started', game: this.snapshot() });
    if (this.over) return;
    this.armFlagTimer();
    if (this.turn === this.engineSide) void this.think();
  }

  dispose() {
    this.generation++;
    this.drawPending = false;
    clearTimeout(this.flagTimer);
    this.deps.engine.terminate();
  }

  handle(message: ClientMessage) {
    if (message.type === 'game.start' || message.type === 'game.resume') return;
    if (this.over) return this.deps.send({ type: 'error', code: 'game-over' });
    switch (message.type) {
      case 'move':
        return this.playerMove(message.uci);
      case 'takeback':
        return this.takeback();
      case 'resign':
        return this.finish({
          result: this.game.color === 'white' ? '0-1' : '1-0',
          reason: 'resign',
        });
      case 'draw.offer':
        return this.offerDraw();
      // No coach, revenge or chances without the server.
      default:
        return;
    }
  }

  snapshot(): GameSnapshot {
    return {
      ...this.game,
      moves: [...this.moves],
      clocks: this.clockSnapshot(),
      over: this.over,
    };
  }

  private get engineSide(): Side {
    return other(this.game.color);
  }

  private get turn(): Side {
    return sideOf(this.chess.turn());
  }

  private get gamePlies() {
    return this.moves.length - this.game.setupPlies;
  }

  private get clockRunning() {
    return this.clocks !== null && this.over === null && this.gamePlies >= 2;
  }

  private persist() {
    if (this.over) return this.deps.save(null);
    this.deps.save({
      game: this.snapshot(),
      clocks: this.clocks && { ...this.clocks },
      turnStartedAt: this.turnStartedAt,
      startedAt: this.startedAt,
    });
  }

  private clockSnapshot(): Clocks {
    if (!this.clocks) return null;
    const clocks = { ...this.clocks, running: null as Side | null };
    if (this.clockRunning) {
      clocks[this.turn] = Math.max(0, clocks[this.turn] - (this.now() - this.turnStartedAt));
      clocks.running = this.turn;
    }
    return clocks;
  }

  private isLegal(uci: string) {
    const { from, to, promotion } = parseUci(uci);
    return this.chess
      .moves({ verbose: true })
      .some((m) => m.from === from && m.to === to && m.promotion === promotion);
  }

  private playerMove(uci: string) {
    if (this.turn !== this.game.color)
      return this.deps.send({ type: 'error', code: 'not-your-turn' });
    if (!this.isLegal(uci)) return this.deps.send({ type: 'error', code: 'invalid-move' });
    if (!this.applyMove(uci)) return;
    this.deps.send({ type: 'move.ack', uci, clocks: this.clockSnapshot() });
    if (this.checkStatus()) return;
    this.persist();
    void this.think();
  }

  /** Charges the mover's clock and plays the move; returns false when the mover had already flagged. */
  private applyMove(uci: string): boolean {
    const side = this.turn;
    if (this.clocks && this.clockRunning) {
      const remaining = this.clocks[side] - (this.now() - this.turnStartedAt);
      if (remaining <= 0) {
        this.flag(side);
        return false;
      }
      this.clocks[side] = remaining + (this.game.timeControl?.incrementMs ?? 0);
    }
    this.chess.move(parseUci(uci));
    this.moves.push(uci);
    this.turnStartedAt = this.now();
    this.armFlagTimer();
    return true;
  }

  private armFlagTimer() {
    clearTimeout(this.flagTimer);
    if (!this.clocks || !this.clockRunning) return;
    const side = this.turn;
    const left = this.clocks[side] - (this.now() - this.turnStartedAt);
    this.flagTimer = setTimeout(
      () => {
        if (this.over || this.turn !== side || !this.clocks) return;
        if (this.clocks[side] - (this.now() - this.turnStartedAt) > 0) this.armFlagTimer();
        else this.flag(side);
      },
      Math.max(0, left),
    );
  }

  private flag(side: Side) {
    if (this.clocks) this.clocks[side] = 0;
    const winner = other(side);
    this.finish(
      hasMatingMaterial(this.chess, winner)
        ? { result: winner === 'white' ? '1-0' : '0-1', reason: 'timeout' }
        : { result: '1/2-1/2', reason: 'timeout-vs-insufficient' },
    );
  }

  private checkStatus(): boolean {
    const status = gameStatus(this.chess);
    if (status.kind === 'playing') return false;
    if (status.kind === 'checkmate') {
      this.finish({ result: status.winner === 'white' ? '1-0' : '0-1', reason: 'checkmate' });
    } else {
      this.finish({ result: '1/2-1/2', reason: status.reason });
    }
    return true;
  }

  private finish(over: GameOver) {
    const clocks = this.clockSnapshot();
    if (this.clocks && clocks) {
      this.clocks.white = Math.max(0, clocks.white);
      this.clocks.black = Math.max(0, clocks.black);
    }
    this.over = over;
    this.generation++;
    this.drawPending = false;
    clearTimeout(this.flagTimer);
    this.deps.engine.stop();
    this.deps.send({ type: 'game.over', over, clocks: this.clockSnapshot() });
    this.persist();
    const { gameId, color, rating, timeControl, startFen, setupPlies } = this.game;
    this.deps.ended({
      id: gameId,
      color,
      rating,
      timeControl,
      startFen,
      setupPlies,
      moves: [...this.moves],
      over,
      startedAt: this.startedAt,
      endedAt: new Date(this.now()).toISOString(),
    });
  }

  private async think(attempt = 0): Promise<void> {
    const generation = ++this.generation;
    const side = this.turn;
    const started = this.now();
    const budget = engineThinkTime({
      timeControl: this.game.timeControl,
      remainingMs: this.clockSnapshot()?.[side] ?? null,
      ply: this.moves.length,
      random: this.random,
    });
    const uci = await this.search(
      this.chess.fen(),
      Math.max(MIN_SEARCH_MS, Math.min(budget, MAX_SEARCH_MS)),
    );
    if (generation !== this.generation || this.over) return;
    if (!uci || !this.isLegal(uci)) {
      if (attempt === 0) return this.think(1);
      return this.deps.send({ type: 'error', code: 'engine-unavailable' });
    }
    const rest = budget - (this.now() - started);
    if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
    if (generation !== this.generation || this.over) return;
    if (!this.applyMove(uci)) return;
    this.deps.send({ type: 'engine.move', uci, clocks: this.clockSnapshot() });
    if (this.checkStatus()) return;
    this.persist();
    if (this.drawPending) void this.answerDraw();
  }

  private async search(fen: string, movetimeMs: number): Promise<string | null> {
    const { engine } = this.deps;
    const { rating, personality } = this.game;
    if (personality === 'full') {
      const analysis = await engine.analyse(fen, { limit: { movetimeMs } }, undefined, {
        UCI_LimitStrength: false,
      });
      return analysis?.bestMove ?? null;
    }
    if (rating < MIN_UCI_ELO) {
      const params = weakPlayParams(rating);
      const analysis = await engine.analyse(
        fen,
        { limit: { depth: params.depth }, multiPv: params.multiPv },
        undefined,
        { UCI_LimitStrength: false },
      );
      return analysis && (pickWeakMove(analysis.lines, rating, this.random) ?? analysis.bestMove);
    }
    const analysis = await engine.analyse(fen, { limit: { movetimeMs } }, undefined, {
      UCI_LimitStrength: true,
      UCI_Elo: Math.min(Math.round(rating), MAX_UCI_ELO),
    });
    return analysis?.bestMove ?? null;
  }

  /** The engine has one search at a time: an offer made while it thinks waits for its move. */
  private offerDraw() {
    if (this.drawPending) return;
    this.drawPending = true;
    if (this.turn === this.game.color) void this.answerDraw();
  }

  private async answerDraw() {
    const fen = this.chess.fen();
    const engineToMove = this.turn === this.engineSide;
    const analysis = await this.deps.engine.analyse(
      fen,
      { limit: { depth: DRAW_DEPTH } },
      undefined,
      { UCI_LimitStrength: false },
    );
    // A move cancelled this search: the offer is answered after the engine's reply instead.
    if (this.over || !this.drawPending || this.chess.fen() !== fen) return;
    this.drawPending = false;
    const score = analysis?.lines[0]?.score;
    const cp = score ? scoreToCp(score) : null;
    if (cp !== null && engineAcceptsDraw(engineToMove ? cp : -cp, this.gamePlies)) {
      this.finish({ result: '1/2-1/2', reason: 'agreement' });
    } else {
      this.deps.send({ type: 'draw.declined' });
    }
  }

  private takeback() {
    const moverOf = (index: number): Side =>
      index % 2 === 0 ? this.startTurn : other(this.startTurn);
    let index = this.moves.length - 1;
    while (index >= this.game.setupPlies && moverOf(index) !== this.game.color) index--;
    if (index < this.game.setupPlies) {
      return this.deps.send({ type: 'error', code: 'invalid-move' });
    }
    if (this.clocks && this.clockRunning) {
      this.clocks[this.turn] -= this.now() - this.turnStartedAt;
    }
    const increment = this.game.timeControl?.incrementMs ?? 0;
    if (this.clocks && increment > 0) {
      // Time spent stays spent, but the increments earned by the undone moves go back.
      for (let ply = index; ply < this.moves.length; ply++) {
        if (ply - this.game.setupPlies < 2) continue;
        const mover = moverOf(ply);
        this.clocks[mover] = Math.max(0, this.clocks[mover] - increment);
      }
    }
    this.generation++;
    this.drawPending = false;
    this.deps.engine.stop();
    this.moves = this.moves.slice(0, index);
    this.chess = replay(this.game.startFen, this.moves).chess;
    this.turnStartedAt = this.now();
    this.armFlagTimer();
    this.deps.send({ type: 'takeback.done', moves: [...this.moves], clocks: this.clockSnapshot() });
    this.persist();
  }
}

/**
 * The server game the page was playing, as a local game that carries on from the same position
 * and clocks. It keeps the server's id, so its upload replaces what the server records.
 */
export function handoverSave(
  state: EngineGameState,
  perfNow: number,
  now: number,
): LocalGameSave | null {
  const { game, clocks } = state;
  if (!game || state.over) return null;
  return {
    game: {
      ...game,
      personality: game.personality === 'human' ? 'limited' : game.personality,
      opportunity: 'off',
      opportunities: state.opportunities,
      moves: state.moves,
      clocks: null,
      over: null,
      reviews: Object.values(state.reviews),
      comments: state.comments,
      standIn: false,
      revenge: state.revenge && { ...state.revenge, pause: null },
    },
    clocks: clocks && {
      white: clockTime(clocks, state.clocksAt, 'white', perfNow),
      black: clockTime(clocks, state.clocksAt, 'black', perfNow),
    },
    turnStartedAt: now,
    startedAt: new Date(now).toISOString(),
  };
}
