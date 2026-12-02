import {
  buildMoveReport,
  HUMAN_LEVEL_STEP,
  suggestionViews,
  type Coach,
  type EngineLine,
  type HumanModel,
} from '@sparring/coach';
import {
  isError,
  moveAccuracy,
  type CoachMessage,
  type CoachSettings,
  type MoveReview,
  type ServerMessage,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import { askCoach } from './ask.js';

export interface LineEngine {
  /** Best lines for the side to move in `fen`, best first. */
  lines(fen: string, multiPv: number): Promise<EngineLine[]>;
}

export interface GameCoachDeps {
  engine: LineEngine;
  coach: Coach;
  /** Who the coach's daily quota is counted for. */
  subject: string;
  rating: number;
  send: (message: ServerMessage) => void;
  /** Maia, with the game's rating on the Lichess scale; reviews go on without it when it fails. */
  human?: { model: HumanModel; rating: number } | null;
}

export interface PlayedMove {
  fenBefore: string;
  uci: string;
  /** 1-based index of the move in the game. */
  ply: number;
  byPlayer: boolean;
  startFen: string;
  /** Moves from `startFen` to `fenBefore`. */
  history: readonly string[];
}

const MULTI_PV = 3;
const CACHE_SIZE = 32;

/** Reviews and comments the moves of one game, in order, and answers the player's questions. */
export class GameCoach {
  private reviews = new Map<number, MoveReview>();
  private comments: CoachMessage[] = [];
  private queue: Promise<void> = Promise.resolve();
  /** Bumped by a takeback so work on undone moves is dropped. */
  private epoch = 0;
  private disposed = false;
  private analyses = new Map<string, Promise<EngineLine[]>>();

  constructor(
    private settings: CoachSettings,
    private readonly deps: GameCoachDeps,
  ) {}

  get current(): CoachSettings {
    return this.settings;
  }

  snapshot() {
    return {
      coach: this.settings,
      reviews: [...this.reviews.values()].sort((a, b) => a.ply - b.ply),
      comments: [...this.comments],
    };
  }

  configure(settings: CoachSettings) {
    this.settings = settings;
  }

  dispose() {
    this.disposed = true;
    this.epoch++;
  }

  /** Forgets reviews and comments of the moves after `plies`. */
  truncate(plies: number) {
    this.epoch++;
    for (const ply of this.reviews.keys()) if (ply > plies) this.reviews.delete(ply);
    this.comments = this.comments.filter((c) => c.ply === null || c.ply <= plies);
  }

  moved(move: PlayedMove) {
    if (this.settings.level === 'off') return;
    if (!move.byPlayer && this.settings.level !== 'think-aloud') return;
    const epoch = this.epoch;
    this.queue = this.queue.then(() => this.review(move, epoch)).catch(() => undefined);
  }

  /** Waits for the moves played so far to be reviewed (tests). */
  idle(): Promise<void> {
    return this.queue;
  }

  async ask(id: string, question: string, fen: string, history: readonly string[]) {
    const epoch = this.epoch;
    const { lang, tone } = this.settings;
    const result = await askCoach(
      { lines: (position, multiPv) => this.lines(position, multiPv) },
      this.deps.coach,
      { fen, question, history, lang, tone, rating: this.deps.rating, subject: this.deps.subject },
      (text) => this.send(epoch, { type: 'coach.delta', id, ply: null, question, text }),
    );
    if (this.disposed) return;
    const message: CoachMessage = { id, ply: null, question, ...result };
    this.comments.push(message);
    this.deps.send({ type: 'coach.done', message });
  }

  private send(epoch: number, message: ServerMessage) {
    if (epoch === this.epoch && !this.disposed) this.deps.send(message);
  }

  private lines(fen: string, multiPv: number): Promise<EngineLine[]> {
    const key = `${multiPv}|${fen}`;
    let pending = this.analyses.get(key);
    if (!pending) {
      pending = this.deps.engine.lines(fen, multiPv);
      this.analyses.set(key, pending);
      if (this.analyses.size > CACHE_SIZE) this.analyses.delete(this.analyses.keys().next().value!);
      pending.catch(() => this.analyses.delete(key));
    }
    return pending;
  }

  private async humanProbabilities(move: PlayedMove) {
    const human = this.deps.human;
    if (!human) return undefined;
    const [moves] = await human
      .model([
        {
          fen: move.startFen,
          moves: [...move.history],
          eloSelf: human.rating + HUMAN_LEVEL_STEP,
          eloOppo: human.rating,
        },
      ])
      .catch(() => []);
    return moves;
  }

  private async review(move: PlayedMove, epoch: number) {
    const chess = new Chess(move.fenBefore);
    chess.move({ from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), promotion: move.uci[4] });
    const [linesBefore, linesAfter, humanProbabilities] = await Promise.all([
      this.lines(move.fenBefore, MULTI_PV),
      this.lines(chess.fen(), MULTI_PV),
      this.humanProbabilities(move),
    ]);
    if (epoch !== this.epoch || this.disposed) return;
    const report = buildMoveReport({
      fen: move.fenBefore,
      played: move.uci,
      linesBefore,
      linesAfter,
      ...(humanProbabilities && { humanProbabilities }),
    });
    if (!report) return;

    const { classification } = report;
    if (move.byPlayer) {
      const review: MoveReview = {
        ply: move.ply,
        class: classification.class,
        winBefore: classification.winBefore,
        winAfter: classification.winAfter,
        accuracy: moveAccuracy(classification.winBefore, classification.winAfter),
        best: report.best?.uci ?? null,
        bestSan: report.bestLine[0] ?? null,
        suggestions: suggestionViews(report.suggestions),
      };
      this.reviews.set(move.ply, review);
      this.deps.send({ type: 'move.review', review });
    }

    const { level, lang, tone } = this.settings;
    const comment = move.byPlayer
      ? level === 'every' || level === 'think-aloud' || isError(classification.class)
      : level === 'think-aloud';
    if (!comment) return;
    const id = `ply-${move.ply}`;
    const result = await this.deps.coach.commentMove(
      report,
      move.byPlayer ? 'player' : 'opponent',
      { lang, tone, rating: this.deps.rating, subject: this.deps.subject },
      (text) => this.send(epoch, { type: 'coach.delta', id, ply: move.ply, question: null, text }),
    );
    if (epoch !== this.epoch || this.disposed) return;
    const message: CoachMessage = { id, ply: move.ply, question: null, ...result };
    this.comments.push(message);
    this.deps.send({ type: 'coach.done', message });
  }
}
