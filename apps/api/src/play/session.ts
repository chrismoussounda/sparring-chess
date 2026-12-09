import { randomUUID } from 'node:crypto';
import type { gameStartSchema } from '@sparring/shared';
import {
  engineAcceptsDraw,
  engineThinkTime,
  gameStatus,
  hasMatingMaterial,
  imitateThinkTime,
  isValidFen,
  MAX_SEARCH_MS,
  MIN_SEARCH_MS,
  parseUci,
  positionDistance,
  positionKey,
  replay,
  scoreToCp,
  sideOf,
  START_FEN,
  winPercentFromCp,
  timeClassOfControl,
  toLichess,
  type BlunderExplain,
  type Clocks,
  type ErrorCode,
  type GameOver,
  type GameSnapshot,
  type MoveReason,
  type OpportunityLevel,
  type OpportunityMode,
  type OpportunityView,
  type RevengeOutcome,
  type RevengeTarget,
  type RevengeView,
  type ScoutStyle,
  type ServerMessage,
  type Side,
  type TimeControl,
  type TreeMove,
} from '@sparring/shared';
import {
  tookOpportunity,
  type Coach,
  type HumanModel,
  type Opportunity,
  type OpportunityChoice,
} from '@sparring/coach';
import {
  COACH_OFF,
  GUIDE_MASTERED_AFTER,
  WIN_DROP,
  guideRate,
  type CoachSettings,
  type GuideKind,
} from '@sparring/shared';
import {
  blunderRisk,
  pickGuideQuestion,
  refutation,
  warns,
  type BlunderRisk,
  type CoachSupport,
} from '@sparring/tactics';
import type { Chess } from 'chess.js';
import type { z } from 'zod';
import { GameCoach, type LineEngine } from '../coach/gameCoach.js';
import type { PlayEngine, SteerSource } from './engine.js';

export type StartOptions = Omit<
  z.output<typeof gameStartSchema>,
  'type' | 'coach' | 'opportunity' | 'opportunityLevel' | 'token' | 'revenge' | 'imitate'
> & {
  coach?: CoachSettings;
  opportunity?: OpportunityMode;
  opportunityLevel?: OpportunityLevel;
  /** Time left on each side at the start, as in the past game a revenge jump comes from. */
  clocks?: { white: number; black: number } | null;
};

/** A chance on most of the opponent's eligible moves would stop being a lesson. */
export const OFFER_RATE = 0.8;
/** Plies between two chances, so the player has time to answer and play on. */
export const OFFER_GAP = 4;
/** A chance search can take most of a second, more than the opponent's clock allows when it runs low. */
export const MIN_OFFER_THINK_MS = 600;

interface RevengeTrap {
  distance: number;
  /** The player's win chances in the position; still being searched when the game opens on it. */
  win: number | Promise<number>;
  /** Win-% points the old move costs in this position. */
  cost: number;
}

interface Chance {
  view: OpportunityView;
  opportunity: Opportunity;
}

export interface ChanceLog {
  offered(ply: number, fen: string, opportunity: Opportunity, level: OpportunityLevel): void;
  answered(ply: number, taken: boolean | null, played?: string): void;
  truncate(plies: number): void;
}
export type SessionMessage =
  | { type: 'move'; uci: string; clockMs?: number; ask?: boolean; reason?: string }
  | { type: 'takeback' }
  | { type: 'resign' }
  | { type: 'draw.offer' }
  | { type: 'revenge.help' }
  | { type: 'coach.settings'; coach: CoachSettings }
  | { type: 'coach.ask'; id: string; question: string }
  | { type: 'guide.answer'; ply: number; kind: GuideKind; correct: boolean };

export interface SessionGuide {
  /** Kinds the player has down, which are not asked. */
  skip: GuideKind[];
  answered(kind: GuideKind, correct: boolean): void;
}

/**
 * Positions this close to the target may stop the game. Past the one-move mark (about 2.5) the
 * distance alone says little: on the dev games the old move still loses near a third of the time.
 */
export const REVENGE_PAUSE_DISTANCE = 6;
/** Share of the old drop the old move must still cost here for the position to hold the same trap. */
export const REVENGE_TRAP_SHARE = 0.5;
/** Plies before another pause, when the player's answer was neither the old mistake nor a good move. */
export const REVENGE_PAUSE_GAP = 6;

export interface RevengeGoal {
  target: RevengeTarget;
  played: string;
  /** Win-% points the mistake cost. */
  drop: number;
  /** The past game's moves before the mistake, from the standard start. */
  line: string[];
  record(result: {
    outcome: RevengeOutcome;
    ply: number;
    fen: string;
    played: string;
    helped: boolean;
  }): void;
}

/** How much of the client's own clock reading is trusted over the server's, to absorb network lag. */
export const MAX_LAG_MS = 1000;

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ImitateGoal {
  view: NonNullable<GameSnapshot['imitate']>;
  style: Pick<ScoutStyle, 'aggression' | 'tradeTendency' | 'clock'>;
  /** Their Lichess-scale rating for the game's time class. */
  rating: number | null;
  /** Their moves from a position when they had this colour. */
  tree(color: Side, position: string): Promise<TreeMove[]>;
}

export interface SessionCoachDeps {
  service: Coach;
  engine: LineEngine;
  subject: string;
  human?: HumanModel | null;
}

export interface EndedGame {
  sessionId: string;
  over: GameOver;
  color: Side;
  /** Moves played in this game, without the ones it started from. */
  plies: number;
  rating: number;
  timeControl: TimeControl;
  /** After the setup moves, so a revenge jump does not store the past game again. */
  startFen: string;
  moves: string[];
  clocksMs: (number | null)[];
  startedAt: Date;
  /** False when no device was connected, as when the page plays on offline after a handover. */
  attended: boolean;
  warnings: number;
  /** At its engine level from the usual start with no takeback, so it measures the player. */
  measured: boolean;
  /** The reasons the player gave for their moves, numbered like `moves`, once all are judged. */
  reasons: Promise<MoveReason[]>;
}

export interface SessionDeps {
  engine: PlayEngine;
  ended?: ((game: EndedGame) => void) | null;
  random?: () => number;
  coach?: SessionCoachDeps | null;
  chances?: ((sessionId: string) => ChanceLog) | null;
  chanceChoice?: OpportunityChoice | null;
  /** A known player's own Lichess-scale rating, for Maia. */
  playerRating?: number | null;
  revenge?: RevengeGoal | null;
  imitate?: ImitateGoal | null;
  /** How readily the beginner coach holds back a losing move (0 never). */
  coachSupport?: CoachSupport;
  guide?: SessionGuide | null;
}

export class PlaySession {
  readonly id = randomUUID();
  readonly color: Side;
  private chess: Chess;
  private moves: string[];
  private clocks: { white: number; black: number } | null;
  private clocksMs: (number | null)[] = [];
  private readonly startedAt = new Date();
  private turnStartedAt = Date.now();
  private over: GameOver | null = null;
  /** Bumped whenever the position changes under a pending engine search, so its result is dropped. */
  private generation = 0;
  private flagTimer: NodeJS.Timeout | undefined;
  private searchGeneration = -1;
  private drawPending = false;
  private readonly startTurn: Side;
  private listener: ((message: ServerMessage) => void) | null = null;
  private readonly pending: ServerMessage[] = [];
  private readonly random: () => number;
  private readonly coach: GameCoach | null;
  private coachSettings: CoachSettings;
  private chances: Chance[] = [];
  private standIn = false;
  private readonly log: ChanceLog | null;
  private readonly revenge: RevengeGoal | null;
  private revengeView: RevengeView | null = null;
  /** The paused position's scores, from the check that stopped the game. */
  private pauseTrap: RevengeTrap | null = null;
  private helped = false;
  /** Plies of the pauses still on the board; a takeback drops the ones it undoes. */
  private pausePlies: number[] = [];
  /** The ply where the player answered at the target itself; there is nothing left to jump to. */
  private targetAnswered: number | null = null;
  private warnings = 0;
  private takebacks = 0;
  /** Why the player said they chose the move they are sending, until it is played. */
  private reason: string | undefined;
  private guideAsked: { ply: number; kind: GuideKind } | null = null;
  private readonly guideStreaks = new Map<GuideKind, number>();
  private readonly guideSkip: GuideKind[];
  private takingBack = false;

  private constructor(
    private readonly options: StartOptions & { startFen: string },
    private readonly setupPlies: number,
    private readonly engine: PlayEngine,
    random: (() => number) | undefined,
    coach: SessionCoachDeps | null,
    chances: ((sessionId: string) => ChanceLog) | null,
    private readonly chanceChoice: OpportunityChoice | null,
    private readonly playerRating: number | null,
    revenge: RevengeGoal | null,
    private readonly imitate: ImitateGoal | null,
    private readonly ended: ((game: EndedGame) => void) | null,
    private readonly coachSupport: CoachSupport,
    private readonly guide: SessionGuide | null,
  ) {
    this.log = chances?.(this.id) ?? null;
    this.guideSkip = [...(guide?.skip ?? [])];
    this.revenge = revenge;
    if (revenge)
      this.revengeView = { target: revenge.target, pause: null, result: null, left: null };
    this.random = random ?? Math.random;
    this.coachSettings = options.coach ?? COACH_OFF;
    this.coach = coach
      ? new GameCoach(this.coachSettings, {
          engine: coach.engine,
          coach: coach.service,
          subject: coach.subject,
          rating: options.rating,
          send: (message) => this.send(message),
          human: coach.human && {
            model: coach.human,
            // Maia-3 learned from Lichess games, whose ratings run higher than chess.com's.
            rating:
              playerRating ?? toLichess(options.rating, timeClassOfControl(options.timeControl)),
          },
        })
      : null;
    this.color = revenge
      ? revenge.target.color
      : options.color === 'random'
        ? this.random() < 0.5
          ? 'white'
          : 'black'
        : options.color;
    this.startTurn = sideOf(replay(options.startFen, []).chess.turn());
    const { chess } = replay(options.startFen, options.moves);
    this.chess = chess;
    this.moves = [...options.moves];
    this.clocks = options.timeControl
      ? (options.clocks ?? {
          white: options.timeControl.initialMs,
          black: options.timeControl.initialMs,
        })
      : null;
    if (revenge && this.turn === this.color && this.atTarget(chess.fen())) {
      this.pausePlies.push(this.moves.length);
      this.revengeView!.pause = { ply: this.moves.length, distance: 0 };
      const win = this.engine.evaluate(chess.fen()).then(winPercentFromCp);
      win.catch(() => undefined);
      this.pauseTrap = { distance: 0, win, cost: revenge.drop };
    }
  }

  private atTarget(fen: string) {
    const target = this.revenge?.target.fen;
    return !!target && positionKey(fen) === positionKey(target);
  }

  static create(options: StartOptions, deps: SessionDeps): PlaySession | ErrorCode {
    const startFen = options.startFen ?? START_FEN;
    if (!isValidFen(startFen)) return 'invalid-position';
    let chess: Chess;
    try {
      chess = replay(startFen, options.moves).chess;
    } catch {
      return 'invalid-position';
    }
    if (gameStatus(chess).kind !== 'playing') return 'invalid-position';
    return new PlaySession(
      { ...options, startFen },
      options.moves.length,
      deps.engine,
      deps.random,
      deps.coach ?? null,
      deps.chances ?? null,
      deps.chanceChoice ?? null,
      deps.playerRating ?? null,
      deps.revenge ?? null,
      deps.imitate ?? null,
      deps.ended ?? null,
      deps.coachSupport ?? 0,
      deps.guide ?? null,
    );
  }

  get timeControl(): TimeControl {
    return this.options.timeControl;
  }

  get isOver() {
    return this.over !== null;
  }

  private get engineSide() {
    return other(this.color);
  }

  private get turn(): Side {
    return sideOf(this.chess.turn());
  }

  private get gamePlies() {
    return this.moves.length - this.setupPlies;
  }

  /** Clocks start once each side has made its first move. */
  private get clockStarted() {
    return this.clocks !== null && this.over === null && this.gamePlies >= 2;
  }

  /** The clock stops while a revenge pause waits for the player's move. */
  private get clockRunning() {
    return this.clockStarted && !this.revengeView?.pause;
  }

  attach(listener: (message: ServerMessage) => void) {
    this.listener = listener;
    for (const message of this.pending.splice(0)) listener(message);
    const searching = this.searchGeneration === this.generation;
    if (!this.over && this.turn === this.engineSide && !searching) void this.think();
  }

  detach() {
    this.listener = null;
  }

  dispose() {
    this.detach();
    clearTimeout(this.flagTimer);
    this.generation++;
    this.coach?.dispose();
  }

  /** Waits for the coach to finish with the moves played so far (tests). */
  coachIdle(): Promise<void> {
    return this.coach?.idle() ?? Promise.resolve();
  }

  snapshot(): GameSnapshot {
    return {
      gameId: this.id,
      color: this.color,
      rating: this.options.rating,
      personality: this.options.personality,
      opportunity: this.options.opportunity ?? 'off',
      opportunities: this.chances.map((c) => ({ ...c.view })),
      timeControl: this.options.timeControl,
      startFen: this.options.startFen,
      setupPlies: this.setupPlies,
      moves: [...this.moves],
      clocks: this.clockSnapshot(),
      over: this.over,
      ...(this.standIn && { standIn: true }),
      revenge: this.revengeView && { ...this.revengeView },
      imitate: this.imitate && { ...this.imitate.view },
      ...(this.options.mode === 'adaptive' && { adaptive: true }),
      ...(this.coach?.snapshot() ?? { coach: this.coachSettings, reviews: [], comments: [] }),
    };
  }

  handle(message: SessionMessage) {
    if (message.type === 'coach.settings') {
      this.coachSettings = message.coach;
      return this.coach?.configure(message.coach);
    }
    if (message.type === 'coach.ask') {
      const history = replay(this.options.startFen, this.moves).moves.map((m) => m.san);
      return void this.coach?.ask(message.id, message.question, this.chess.fen(), history);
    }
    if (this.over) return this.send({ type: 'error', code: 'game-over' });
    switch (message.type) {
      case 'move':
        return this.playerMove(message.uci, message.clockMs, message.ask, message.reason);
      case 'takeback':
        return void this.requestTakeback();
      case 'resign':
        return this.finish({
          result: this.color === 'white' ? '0-1' : '1-0',
          reason: 'resign',
        });
      case 'draw.offer':
        return void this.offerDraw();
      case 'revenge.help':
        if (this.revengeView?.pause) this.helped = true;
        return;
      case 'guide.answer':
        return this.answerGuide(message.ply, message.kind, message.correct);
    }
  }

  private send(message: ServerMessage) {
    this.listener?.(message);
  }

  /** For news that comes after the game, which a reconnecting device should still get. */
  notify(message: ServerMessage) {
    if (this.listener) this.listener(message);
    else this.pending.push(message);
  }

  private clockSnapshot(): Clocks {
    if (!this.clocks) return null;
    const clocks = { ...this.clocks, running: null as Side | null };
    if (this.clockRunning) {
      clocks[this.turn] -= Date.now() - this.turnStartedAt;
      clocks.running = this.turn;
    }
    return clocks;
  }

  private playerMove(uci: string, clockMs?: number, ask?: boolean, reason?: string) {
    if (this.turn !== this.color) return this.send({ type: 'error', code: 'not-your-turn' });
    if (!this.isLegal(uci)) return this.send({ type: 'error', code: 'invalid-move' });
    if (ask && this.coachSupport > 0) {
      const risk = blunderRisk(this.chess.fen(), uci);
      if (risk && warns(risk, this.coachSupport)) return void this.warn(uci, clockMs, risk, reason);
    }
    this.reason = reason;
    this.playMove(uci, clockMs);
  }

  /** Board facts flag the move; the engine confirms it really loses before the player is warned. */
  private async warn(
    uci: string,
    clockMs: number | undefined,
    risk: BlunderRisk,
    reason: string | undefined,
  ) {
    const fen = this.chess.fen();
    let confirmed = true;
    if (!risk.mate) {
      try {
        const [before, after] = await Promise.all([
          this.engine.evaluate(fen),
          this.engine.evaluate(replay(fen, [uci]).chess.fen()),
        ]);
        const drop = winPercentFromCp(before) - (100 - winPercentFromCp(after));
        confirmed = drop >= WIN_DROP.blunder;
      } catch {
        // Without the engine the board facts alone decide.
      }
    }
    if (this.over || this.chess.fen() !== fen) return;
    if (!confirmed) {
      this.reason = reason;
      return this.playMove(uci, clockMs);
    }
    this.warnings++;
    this.send({
      type: 'move.warning',
      warning: {
        uci,
        mate: risk.mate,
        hanging: risk.hanging.flatMap(({ square, piece }) =>
          piece === 'k' ? [] : [{ square, piece }],
        ),
        loss: risk.loss,
      },
    });
  }

  private playMove(uci: string, clockMs?: number) {
    const open = this.chances.at(-1);
    const answers = open?.view.taken === null && open.view.ply === this.moves.length;
    const pause = this.revengeView?.pause ?? null;
    const fenBefore = this.chess.fen();
    if (!this.applyMove(uci, clockMs)) return;
    this.send({ type: 'move.ack', uci, clocks: this.clockSnapshot() });
    if (answers) this.judge(open, uci);
    if (pause?.distance === 0) this.targetAnswered = this.moves.length;
    if (pause) this.judgeRevenge(fenBefore, uci);
    if (!this.checkStatus()) void this.think();
  }

  private isLegal(uci: string) {
    const { from, to, promotion } = parseUci(uci);
    return this.chess
      .moves({ verbose: true })
      .some((m) => m.from === from && m.to === to && m.promotion === promotion);
  }

  /** Charges the mover's clock and plays the move; returns false when the mover had already flagged. */
  private applyMove(uci: string, reportedMs?: number): boolean {
    const side = this.turn;
    if (this.clocks && this.clockRunning) {
      const serverRemaining = this.clocks[side] - (Date.now() - this.turnStartedAt);
      const remaining =
        reportedMs === undefined
          ? serverRemaining
          : Math.min(
              this.clocks[side],
              Math.max(serverRemaining, Math.min(reportedMs, serverRemaining + MAX_LAG_MS)),
            );
      if (remaining <= 0) {
        this.flag(side);
        return false;
      }
      this.clocks[side] = remaining + (this.options.timeControl?.incrementMs ?? 0);
    } else if (this.clocks && this.clockStarted) {
      this.clocks[side] += this.options.timeControl?.incrementMs ?? 0;
    }
    if (this.revengeView) this.revengeView.pause = null;
    const fenBefore = this.chess.fen();
    const history = [...this.moves];
    const reason = side === this.color ? this.reason : undefined;
    this.reason = undefined;
    this.chess.move(parseUci(uci));
    this.moves.push(uci);
    this.clocksMs.push(this.clocks ? this.clocks[side] : null);
    this.coach?.moved({
      fenBefore,
      uci,
      ply: this.moves.length,
      byPlayer: side === this.color,
      startFen: this.options.startFen,
      history,
      ...(reason && { reason }),
    });
    this.turnStartedAt = Date.now();
    this.armFlagTimer();
    return true;
  }

  private armFlagTimer() {
    clearTimeout(this.flagTimer);
    if (!this.clocks || !this.clockRunning) return;
    const side = this.turn;
    const left = this.clocks[side] - (Date.now() - this.turnStartedAt);
    this.flagTimer = setTimeout(
      () => {
        if (this.over || this.turn !== side) return;
        const now = this.clocks ? this.clocks[side] - (Date.now() - this.turnStartedAt) : 1;
        if (now > 0) this.armFlagTimer();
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

  /** Returns true when the game ended. */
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
    clearTimeout(this.flagTimer);
    this.send({ type: 'game.over', over, clocks: this.clockSnapshot() });
    this.ended?.({
      sessionId: this.id,
      over,
      color: this.color,
      plies: this.gamePlies,
      rating: this.options.rating,
      timeControl: this.options.timeControl,
      startFen: replay(this.options.startFen, this.moves.slice(0, this.setupPlies)).chess.fen(),
      moves: this.moves.slice(this.setupPlies),
      clocksMs: [...this.clocksMs],
      startedAt: this.startedAt,
      attended: this.listener !== null,
      warnings: this.warnings,
      measured:
        this.options.personality !== 'full' &&
        (this.options.startFen ?? START_FEN) === START_FEN &&
        this.setupPlies === 0 &&
        this.takebacks === 0,
      reasons: this.reasonsOfGame(),
    });
  }

  private async reasonsOfGame(): Promise<MoveReason[]> {
    const coach = this.coach;
    if (!coach) return [];
    await coach.idle();
    return coach
      .movesExplained()
      .filter((r) => r.ply > this.setupPlies)
      .map((r) => ({ ...r, ply: r.ply - this.setupPlies }));
  }

  /** A scouted player takes their own usual time for the phase, held to what their clock allows. */
  private thinkTime(side: Side, fen: string): number {
    const remainingMs = this.clockSnapshot()?.[side] ?? null;
    if (this.imitate && this.options.timeControl && remainingMs !== null) {
      const usual = imitateThinkTime(
        this.imitate.style.clock,
        fen,
        this.moves.length,
        this.options.timeControl.initialMs,
        this.random,
      );
      const most = remainingMs / 8;
      if (usual !== null) return Math.round(Math.min(Math.max(usual, Math.min(250, most)), most));
    }
    return engineThinkTime({
      timeControl: this.options.timeControl,
      remainingMs,
      ply: this.gamePlies,
      random: this.random,
    });
  }

  private imitation(goal: ImitateGoal, side: Side) {
    return {
      tree: (position: string) => goal.tree(side, position),
      style: goal.style,
      rating: goal.rating,
    };
  }

  private async think(attempt = 0): Promise<void> {
    const generation = ++this.generation;
    this.searchGeneration = generation;
    const side = this.turn;
    const fen = this.chess.fen();
    const budget = this.thinkTime(side, fen);
    const started = Date.now();

    let uci: string | null;
    let standIn = this.standIn;
    let steer: SteerSource | undefined;
    let offered: Opportunity | null = null;
    try {
      offered = this.clocks && budget < MIN_OFFER_THINK_MS ? null : await this.offer(fen);
      uci = offered?.uci ?? null;
      if (!uci) {
        const played = await this.engine.play(fen, {
          elo: this.options.rating,
          movetimeMs: Math.max(
            MIN_SEARCH_MS,
            Math.min(budget - (Date.now() - started), MAX_SEARCH_MS),
          ),
          personality: this.options.personality,
          timeControl: this.options.timeControl,
          startFen: this.options.startFen,
          moves: [...this.moves],
          ...(this.playerRating !== null && { playerRating: this.playerRating }),
          ...(this.revenge &&
            !this.revengeView?.result && {
              steer: { line: this.revenge.line },
            }),
          ...(this.imitate && { imitate: this.imitation(this.imitate, side) }),
        });
        uci = played?.uci ?? null;
        standIn = played?.standIn ?? false;
        steer = played?.steer;
      }
    } catch {
      uci = null;
    }
    if (generation !== this.generation || this.over) return;
    if (!uci || !this.isLegal(uci)) {
      if (attempt === 0) return this.think(1);
      this.searchGeneration = -1;
      return this.send({ type: 'error', code: 'engine-unavailable' });
    }

    // The trap check runs while the opponent is still "thinking", so the pause costs no time.
    // Its engine checks can outlast that time: the extra is not charged to the engine's clock.
    const searched = Date.now();
    if (this.revenge) clearTimeout(this.flagTimer);
    let checked = searched;
    const [trap] = await Promise.all([
      this.revengeTrap(uci).finally(() => {
        checked = Date.now();
      }),
      sleep(Math.max(0, budget - (searched - started))),
    ]);
    if (generation !== this.generation || this.over) return;
    const overrun = checked - Math.max(searched, started + budget);
    if (overrun > 0 && this.clockRunning) this.turnStartedAt += overrun;
    if (!this.applyMove(uci)) return;
    this.standIn = standIn;
    this.send({
      type: 'engine.move',
      uci,
      clocks: this.clockSnapshot(),
      ...(standIn && { standIn: true }),
    });
    if (offered) {
      const view = {
        ply: this.moves.length,
        move: offered.san,
        reply: offered.replySan,
        theme: offered.theme,
        taken: null,
      };
      this.chances.push({ view, opportunity: offered });
      this.log?.offered(
        view.ply,
        this.chess.fen(),
        offered,
        this.options.opportunityLevel ?? 'normal',
      );
      this.send({ type: 'opportunity.offered', opportunity: { ...view } });
    }
    if (this.checkStatus()) return;
    if (steer === 'off') this.leaveTarget();
    if (trap) this.pause(trap);
    else if (!offered) this.askGuide();
  }

  private askGuide() {
    if (!this.guide || !this.coachSettings.guide || this.coachSupport === 0) return;
    if (this.random() >= guideRate(this.coachSupport)) return;
    const question = pickGuideQuestion(this.chess.fen(), this.guideSkip, this.random);
    if (!question) return;
    const ply = this.moves.length;
    this.guideAsked = { ply, kind: question.kind };
    this.send({ type: 'guide.question', ply, question });
  }

  /** Counts only the answer to the question still on the board, once. */
  private answerGuide(ply: number, kind: GuideKind, correct: boolean) {
    const asked = this.guideAsked;
    if (!this.guide || !asked || asked.ply !== ply || ply !== this.moves.length) return;
    if (asked.kind !== kind) return;
    this.guideAsked = null;
    this.guide.answered(kind, correct);
    const streak = correct ? (this.guideStreaks.get(kind) ?? 0) + 1 : 0;
    this.guideStreaks.set(kind, streak);
    if (streak >= GUIDE_MASTERED_AFTER && !this.guideSkip.includes(kind)) this.guideSkip.push(kind);
  }

  /**
   * Whether the position after the engine's move should stop the game: on the past game's line
   * only the mistake's own position does; elsewhere a near position where the old move is still
   * legal and still costs a good share of what it cost then.
   */
  private async revengeTrap(uci: string): Promise<RevengeTrap | null> {
    const goal = this.revenge;
    const view = this.revengeView;
    if (!goal || !view || view.result) return null;
    const moves = [...this.moves, uci];
    if (moves.length - (this.pausePlies.at(-1) ?? -Infinity) < REVENGE_PAUSE_GAP) return null;
    const fen = replay(this.chess.fen(), [uci]).chess.fen();
    const target = { fen: goal.target.fen, ply: goal.target.ply - 1 };
    const exact = this.atTarget(fen);
    const onLine =
      this.options.startFen === START_FEN &&
      moves.length < goal.line.length &&
      moves.every((m, i) => goal.line[i] === m);
    if (onLine && !exact) return null;
    const distance = exact ? 0 : positionDistance({ fen, ply: moves.length }, target);
    if (distance > REVENGE_PAUSE_DISTANCE) return null;
    let old: Chess | null = null;
    if (!exact) {
      try {
        old = replay(fen, [goal.played]).chess;
      } catch {
        return null; // the old move is not legal here
      }
      if (old.isGameOver()) return null;
    }
    try {
      const win = winPercentFromCp(await this.engine.evaluate(fen));
      if (!old) return { distance, win, cost: goal.drop };
      const cost = win - (100 - winPercentFromCp(await this.engine.evaluate(old.fen())));
      if (cost < Math.max(WIN_DROP.inaccuracy, goal.drop * REVENGE_TRAP_SHARE)) return null;
      return { distance, win, cost };
    } catch {
      return null;
    }
  }

  /** The game can no longer reach the target, so the player may jump straight to it. */
  private leaveTarget() {
    const view = this.revengeView;
    if (!view || view.result || view.left || this.targetAnswered !== null) return;
    view.left = this.moves.length;
    this.send({ type: 'revenge.left', ply: view.left });
  }

  private pause(trap: RevengeTrap) {
    const view = this.revengeView;
    if (!view || view.result || view.pause) return;
    // Charge the time spent so far before the clock stops.
    if (this.clocks && this.clockRunning) {
      this.clocks[this.turn] -= Date.now() - this.turnStartedAt;
    }
    clearTimeout(this.flagTimer);
    this.pausePlies.push(this.moves.length);
    view.pause = { ply: this.moves.length, distance: trap.distance };
    this.pauseTrap = trap;
    this.send({ type: 'revenge.pause', pause: { ...view.pause }, clocks: this.clockSnapshot() });
  }

  /** The old move, or one as costly as it is here, repeats the mistake; a good move fixes it. */
  private judgeRevenge(fenBefore: string, played: string) {
    const goal = this.revenge;
    const view = this.revengeView;
    const trap = this.pauseTrap;
    const helped = this.helped;
    this.pauseTrap = null;
    this.helped = false;
    if (!goal || !view || !trap) return;
    const ply = this.moves.length;
    const fenAfter = this.chess.fen();
    const settle = (outcome: RevengeOutcome | null) => {
      if (!outcome || view.result || this.moves[ply - 1] !== played) return;
      const san = replay(fenBefore, [played]).moves[0]!.san;
      view.result = { ply, outcome, played: san, fen: fenBefore, ...(helped && { helped }) };
      goal.record({ outcome, ply, fen: fenBefore, played, helped });
      this.send({ type: 'revenge.result', result: { ...view.result } });
    };
    if (played === goal.played) return settle('repeated');
    Promise.all([trap.win, this.engine.evaluate(fenAfter)])
      .then(([win, cp]) => {
        const drop = win - (100 - winPercentFromCp(cp));
        if (drop >= Math.min(goal.drop, trap.cost)) return settle('repeated');
        settle(drop < WIN_DROP.inaccuracy ? 'fixed' : null);
      })
      .catch(() => settle(null));
  }

  private async offer(fen: string): Promise<Opportunity | null> {
    const mode = this.options.opportunity ?? 'off';
    const last = this.chances.at(-1);
    if (mode === 'off' || last?.view.taken === null) return null;
    if (last && this.moves.length - last.view.ply < OFFER_GAP) return null;
    if (this.random() >= OFFER_RATE) return null;
    try {
      return await this.engine.offer(fen, {
        elo: this.options.rating,
        level: this.options.opportunityLevel ?? 'normal',
        ...(this.chanceChoice && { choice: this.chanceChoice }),
        timeControl: this.options.timeControl,
        startFen: this.options.startFen,
        moves: [...this.moves],
        ...(this.playerRating !== null && { playerRating: this.playerRating }),
      });
    } catch {
      return null;
    }
  }

  private judge(chance: Chance, played: string) {
    const fen = this.chess.fen();
    const settle = (taken: boolean) => {
      const stale = this.moves[chance.view.ply] !== played;
      if (stale || !this.chances.includes(chance) || chance.view.taken !== null) return;
      chance.view.taken = taken;
      this.log?.answered(chance.view.ply, taken, played);
      this.send({ type: 'opportunity.result', ply: chance.view.ply, taken });
    };
    // The engine scores the position for the opponent, now to move.
    this.engine
      .evaluate(fen)
      .then((cp) => {
        const after = 100 - winPercentFromCp(cp);
        settle(
          tookOpportunity(chance.opportunity, played, { offered: chance.opportunity.win, after }),
        );
      })
      .catch(() => settle(played === chance.opportunity.reply));
  }

  /** The index of the player's last move, which a takeback undoes with what followed. */
  private takebackTarget(): number | null {
    const moverOf = (index: number): Side =>
      index % 2 === 0 ? this.startTurn : other(this.startTurn);
    let index = this.moves.length - 1;
    while (index >= this.setupPlies && moverOf(index) !== this.color) index--;
    return index < this.setupPlies ? null : index;
  }

  /** While the coach supports the player, a blunder taken back is explained before it is undone. */
  private async requestTakeback() {
    const target = this.takebackTarget();
    if (target === null || this.coachSupport === 0 || !this.engine.line) return this.takeback();
    if (this.takingBack) return;
    this.takingBack = true;
    const uci = this.moves[target];
    const explain = await this.explainBlunder(target).catch(() => null);
    this.takingBack = false;
    if (this.over) return;
    // A move played while the engine looked would be undone in place of the one asked for.
    if (this.takebackTarget() !== target || this.moves[target] !== uci)
      return this.send({ type: 'error', code: 'invalid-move' });
    if (explain) this.send({ type: 'blunder.explain', explain });
    this.takeback();
  }

  private async explainBlunder(index: number): Promise<BlunderExplain | null> {
    if (!this.engine.line) return null;
    const before = replay(this.options.startFen, this.moves.slice(0, index)).chess.fen();
    const uci = this.moves[index]!;
    const after = replay(before, [uci]).chess.fen();
    const [cp, best] = await Promise.all([this.engine.evaluate(before), this.engine.line(after)]);
    const drop = winPercentFromCp(cp) - (100 - winPercentFromCp(scoreToCp(best.score)));
    if (drop < WIN_DROP.blunder) return null;
    const line = refutation(after, best.pv, 'mate' in best.score && best.score.mate > 0);
    return line && { ply: index, uci, ...line };
  }

  private takeback() {
    const moverOf = (index: number): Side =>
      index % 2 === 0 ? this.startTurn : other(this.startTurn);
    const index = this.takebackTarget();
    if (index === null) return this.send({ type: 'error', code: 'invalid-move' });
    this.takebacks++;

    if (this.clocks && this.clockRunning) {
      this.clocks[this.turn] -= Date.now() - this.turnStartedAt;
    }
    const increment = this.options.timeControl?.incrementMs ?? 0;
    if (this.clocks && increment > 0) {
      // Time spent stays spent, but the increments earned by the undone moves go back.
      for (let ply = index; ply < this.moves.length; ply++) {
        if (ply - this.setupPlies < 2) continue;
        const mover = moverOf(ply);
        this.clocks[mover] = Math.max(0, this.clocks[mover] - increment);
      }
    }
    this.generation++;
    if (this.revengeView) {
      this.revengeView.pause = null;
      if ((this.revengeView.left ?? 0) > index) this.revengeView.left = null;
    }
    this.pausePlies = this.pausePlies.filter((ply) => ply <= index);
    // Back at the target itself, the next move answers there again.
    if (this.targetAnswered !== null && index < this.targetAnswered - 1) this.targetAnswered = null;
    this.pauseTrap = null;
    this.helped = false;
    this.moves = this.moves.slice(0, index);
    this.clocksMs = this.clocksMs.slice(0, index - this.setupPlies);
    this.coach?.truncate(this.moves.length);
    this.chances = this.chances.filter((c) => c.view.ply <= this.moves.length);
    this.log?.truncate(this.moves.length);
    const last = this.chances.at(-1);
    if (last && last.view.ply === this.moves.length && last.view.taken !== null) {
      last.view.taken = null;
      this.log?.answered(last.view.ply, null);
    }
    this.chess = replay(this.options.startFen, this.moves).chess;
    this.turnStartedAt = Date.now();
    this.armFlagTimer();
    this.send({ type: 'takeback.done', moves: [...this.moves], clocks: this.clockSnapshot() });
  }

  private async offerDraw() {
    if (this.drawPending) return;
    this.drawPending = true;
    const fen = this.chess.fen();
    const engineToMove = this.turn === this.engineSide;
    try {
      const cp = await this.engine.evaluate(fen);
      if (this.over) return;
      if (engineAcceptsDraw(engineToMove ? cp : -cp, this.gamePlies)) {
        this.finish({ result: '1/2-1/2', reason: 'agreement' });
      } else {
        this.send({ type: 'draw.declined' });
      }
    } catch {
      if (!this.over) this.send({ type: 'draw.declined' });
    } finally {
      this.drawPending = false;
    }
  }
}
