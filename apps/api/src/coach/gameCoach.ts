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
  type MoveReason,
  type MoveReview,
  type ServerMessage,
  type TablebasePosition,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import { askCoach } from './ask.js';

export interface LineEngine {
  /** Best lines for the side to move in `fen`, best first. */
  lines(fen: string, multiPv: number): Promise<EngineLine[]>;
  /** The exact result of a position of few pieces, when a tablebase is at hand. */
  probe?(fen: string): Promise<TablebasePosition | null>;
}

export interface GameCoachDeps {
  engine: LineEngine;
  coach: Coach;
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
  /** Why the player said they chose the move. */
  reason?: string;
}

const MULTI_PV = 3;
const CACHE_SIZE = 32;

export class GameCoach {
  private reviews = new Map<number, MoveReview>();
  private comments: CoachMessage[] = [];
  private reasons = new Map<number, MoveReason>();
  private queue: Promise<void> = Promise.resolve();
  private asking: Promise<void> = Promise.resolve();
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

  // A reason still being judged is kept: the game it belongs to may already be stored.
  dispose() {
    this.disposed = true;
  }

  truncate(plies: number) {
    this.epoch++;
    for (const ply of this.reviews.keys()) if (ply > plies) this.reviews.delete(ply);
    for (const ply of this.reasons.keys()) if (ply > plies) this.reasons.delete(ply);
    this.comments = this.comments.filter((c) => c.ply === null || c.ply <= plies);
  }

  moved(move: PlayedMove) {
    if (this.settings.level === 'off') return;
    if (!move.byPlayer && this.settings.level !== 'think-aloud') return;
    const epoch = this.epoch;
    this.queue = this.queue.then(() => this.review(move, epoch)).catch(() => undefined);
  }

  /** Waits for the moves played so far to be reviewed. */
  idle(): Promise<void> {
    return this.queue;
  }

  /** The reasons the player gave, with the coach's answers, in move order. */
  movesExplained(): MoveReason[] {
    return [...this.reasons.values()].sort((a, b) => a.ply - b.ply);
  }

  /** One question at a time: a socket can send many at once, and each may reach the model. */
  ask(id: string, question: string, fen: string, history: readonly string[]): Promise<void> {
    const answer = this.asking.then(() => this.answer(id, question, fen, history));
    this.asking = answer.catch(() => undefined);
    return answer;
  }

  private async answer(id: string, question: string, fen: string, history: readonly string[]) {
    const epoch = this.epoch;
    const { lang, tone, simple } = this.settings;
    const result = await askCoach(
      { ...this.deps.engine, lines: (position, multiPv) => this.lines(position, multiPv) },
      this.deps.coach,
      {
        fen,
        question,
        history,
        lang,
        tone,
        ...(simple && { simple }),
        rating: this.deps.rating,
        subject: this.deps.subject,
      },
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
    if (epoch !== this.epoch || (this.disposed && !move.reason)) return;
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
      this.send(epoch, { type: 'move.review', review });
    }

    const { level, lang, tone, simple } = this.settings;
    const comment = move.byPlayer
      ? !!move.reason ||
        level === 'every' ||
        level === 'think-aloud' ||
        isError(classification.class)
      : level === 'think-aloud';
    if (!comment) return;
    const id = `ply-${move.ply}`;
    const options = {
      lang,
      tone,
      ...(simple && { simple }),
      rating: this.deps.rating,
      subject: this.deps.subject,
    };
    const question = (move.byPlayer && move.reason) || null;
    const onText = (text: string) =>
      this.send(epoch, { type: 'coach.delta', id, ply: move.ply, question, text });
    const result = question
      ? await this.deps.coach.judgeReason(report, question, options, onText)
      : await this.deps.coach.commentMove(
          report,
          move.byPlayer ? 'player' : 'opponent',
          options,
          onText,
        );
    if (epoch !== this.epoch) return;
    if (question) {
      const best =
        report.best && report.best.uci !== move.uci ? (report.bestLine[0] ?? null) : null;
      this.reasons.set(move.ply, {
        ply: move.ply,
        text: question,
        comment: result.text,
        verdict: { class: classification.class, best },
      });
    }
    if (this.disposed) return;
    const message: CoachMessage = { id, ply: move.ply, question, ...result };
    this.comments.push(message);
    this.deps.send({ type: 'coach.done', message });
  }
}
