import type { DrillLine, DrillMode, DrillMove } from '@sparring/shared';

export const moveKey = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

/** A card the session still has to ask; a card answered earlier in the session is played for you. */
export const isTarget = (move: DrillMove, mode: DrillMode, done: ReadonlySet<string>) =>
  move.own &&
  !done.has(moveKey(move)) &&
  (mode === 'fixes'
    ? move.habit !== undefined && move.status !== null && move.status !== 'later'
    : move.status === (mode === 'review' ? 'due' : 'new'));

export function stepAt(
  line: DrillLine,
  ply: number,
  mode: DrillMode,
  done: ReadonlySet<string>,
): 'auto' | 'ask' | 'end' {
  const move = line.moves[ply];
  if (!move) return 'end';
  if (!line.moves.slice(ply).some((m) => isTarget(m, mode, done))) return 'end';
  return isTarget(move, mode, done) ? 'ask' : 'auto';
}
