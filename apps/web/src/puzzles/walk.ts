import { winPercent, type MoveExplanation, type Score } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { TFunction } from 'i18next';
import { lineStartsAfter } from '../games/explain.js';
import { sanLine } from '../games/explore.js';
import { moveIdeaText } from './moveIdea.js';
import { materialBalance, walkLine, type LineStep } from './session.js';

/** The engine's view of a refuted move, for the player: win chances before and after it. */
export interface Refutation {
  /** Null when the puzzle has no stored candidates to say what the best move kept. */
  before: number | null;
  after: number;
  /** The opponent mates in this many moves. */
  mateIn: number | null;
}

export interface Walk {
  base: string;
  /** The line asked for; `steps` may go on with an exchange. */
  line: readonly string[];
  steps: LineStep[];
  /** The step shown, from 1. */
  at: number;
  /** The game move's explanation goes with the walk. */
  explained: boolean;
  refutation: Refutation | null;
}

/** How a line ends for `side`: a mate either way, a dead draw, or the material won or lost on the way. */
export type WalkEnd =
  | { kind: 'mate'; won: boolean }
  | { kind: 'draw'; reason: 'stalemate' | 'material' }
  | { kind: 'material'; gain: number };

export function walkEnd(base: string, steps: readonly LineStep[], side: 'w' | 'b'): WalkEnd {
  const last = steps[steps.length - 1];
  if (!last) return { kind: 'material', gain: 0 };
  const chess = new Chess(last.fen);
  if (chess.isCheckmate()) return { kind: 'mate', won: chess.turn() !== side };
  if (chess.isStalemate()) return { kind: 'draw', reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { kind: 'draw', reason: 'material' };
  return { kind: 'material', gain: materialBalance(last.fen, side) - materialBalance(base, side) };
}

/** `score` is the engine's, for the opponent to move after the refuted move. */
export function refutationOf(score: Score, before: number | null): Refutation {
  return {
    before: before === null ? null : Math.round(before),
    after: Math.round(100 - winPercent(score)),
    mateIn: 'mate' in score && score.mate > 0 ? score.mate : null,
  };
}

/** What the move of the step shown does. */
export function walkStepText(
  t: TFunction,
  san: (s: string) => string,
  walk: Walk,
  side: 'w' | 'b',
): string | null {
  const step = walk.steps[walk.at - 1];
  if (!step) return null;
  const fen = walk.at === 1 ? walk.base : walk.steps[walk.at - 2]!.fen;
  return moveIdeaText(t, san, fen, step.uci, new Chess(fen).turn() === side);
}

/** How the line ends: mate, material, or when material stays even, what the engine says. */
export function walkEndText(t: TFunction, end: WalkEnd, refutation: Refutation | null): string {
  if (end.kind === 'mate') return t(end.won ? 'puzzles.walk.youMate' : 'puzzles.walk.mated');
  if (end.kind === 'draw') return t(`puzzles.walk.draw.${end.reason}`);
  if (refutation?.mateIn) return t('puzzles.walk.mateAgainst', { count: refutation.mateIn });
  if (end.gain !== 0)
    return t(end.gain > 0 ? 'puzzles.material.up' : 'puzzles.material.down', {
      count: Math.abs(end.gain),
    });
  if (!refutation) return t('puzzles.material.even');
  if (refutation.before === null)
    return t('puzzles.walk.chancesAfter', { after: refutation.after });
  // A shallow engine can rate the wrong move as good or better: only a real fall is called a drop.
  if (refutation.after >= refutation.before) return t('puzzles.material.even');
  return t('puzzles.walk.chances', { before: refutation.before, after: refutation.after });
}

/**
 * The game move then the line its explanation quotes after it, as UCI, so a walk of the game move
 * shows the moves its text names; null when the explanation has no line after the move.
 */
export function explainedLine(
  fen: string,
  played: string,
  explanation: MoveExplanation | null,
): string[] | null {
  if (!explanation || !lineStartsAfter(explanation)) return null;
  const after = walkLine(fen, [played])[0];
  const line = after ? sanLine(after.fen, explanation.line) : [];
  return line.length > 0 ? [played, ...line.map((move) => move.uci)] : null;
}
