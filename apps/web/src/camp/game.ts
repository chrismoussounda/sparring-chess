import type { CampTurn } from '@sparring/shared';

/** A position of the camp: the moves that led to it and what the coach said there. */
export interface CampStep {
  moves: string[];
  turn: CampTurn;
}

/** A branch the player picked is already the last move sent; only the opponent's own reply is new. */
export const movesAfter = (turn: CampTurn, sent: readonly string[]) =>
  turn.reply && sent.at(-1) !== turn.reply.uci ? [...sent, turn.reply.uci] : [...sent];

/**
 * Back to the position before the player's last move, so a weak move can be tried again.
 * The first step is kept: there is nothing before it.
 */
export function retry(steps: readonly CampStep[]): CampStep[] {
  return steps.length > 1 ? steps.slice(0, -1) : [...steps];
}

/** The opponent's other reply: the same moves with the last one swapped. */
export function branchMoves(step: CampStep, uci: string): string[] {
  return [...step.moves.slice(0, -1), uci];
}
