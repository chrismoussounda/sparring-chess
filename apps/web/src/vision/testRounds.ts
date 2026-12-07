import {
  createRandom,
  fewestMoves,
  riderMoves,
  visionRound,
  type Rider,
  type VisionGameId,
  type VisionRound,
} from '@sparring/shared';
import { Chess, type Square } from 'chess.js';
import type { VisionPick, VisionRun } from './run.js';

type Kind = VisionRound['kind'];
export type RoundOf<K extends Kind> = Extract<VisionRound, { kind: K }>;
type MovePick = Extract<VisionPick, { kind: 'move' }>;

const GAME: Record<Kind, VisionGameId> = {
  find: 'find-square',
  name: 'name-square',
  colour: 'square-colour',
  route: 'knight-route',
  capture: 'capture-pawns',
  checks: 'find-checks',
  attacked: 'attacked-pieces',
  read: 'read-move',
  write: 'write-move',
};

/** Round `index` of a seeded run of the game that makes `kind` rounds. */
export const roundOf = <K extends Kind>(kind: K, seed = 1, index = 0) =>
  visionRound(GAME[kind], createRandom(seed), index) as RoundOf<K>;

const targetsLeft = (run: VisionRun): string[] => {
  const { round } = run;
  if (round.kind === 'route') return [round.to];
  if (round.kind === 'capture') return round.pawns.filter((p) => !run.taken.includes(p));
  return [];
};

const pieceOf = (run: VisionRun): Rider => (run.round.kind === 'capture' ? run.round.piece : 'n');

/** A move of the shortest way on, read from the shared `fewestMoves`. */
export function shortestStep(run: VisionRun): MovePick {
  const piece = pieceOf(run);
  const left = targetsLeft(run);
  const from = run.at!;
  const need = fewestMoves(piece, from, left)!;
  const to = riderMoves(piece, from, new Set(left)).find(
    (s) => fewestMoves(piece, s, left) === need - 1,
  )!;
  return { kind: 'move', from, to };
}

/** A move that makes the way longer, so the round can't end at its fewest moves. */
export function detourStep(run: VisionRun): MovePick {
  const piece = pieceOf(run);
  const left = targetsLeft(run);
  const from = run.at!;
  const need = fewestMoves(piece, from, left)!;
  const to = riderMoves(piece, from, new Set(left)).find((s) => {
    const after = fewestMoves(piece, s, left);
    return after !== null && after >= need;
  })!;
  return { kind: 'move', from, to };
}

/** A legal move of the side to move that does not give check. */
export function quietMove(round: RoundOf<'checks'>): MovePick {
  const move = new Chess(round.fen)
    .moves({ verbose: true })
    .find((m) => !round.answers.includes(m.from + m.to))!;
  return { kind: 'move', from: move.from, to: move.to };
}

/** The squares of the side to move's pieces, king included. */
export function ownSquares(fen: string): string[] {
  const chess = new Chess(fen);
  return chess
    .board()
    .flat()
    .filter((p) => p && p.color === chess.turn())
    .map((p) => p!.square as Square);
}

export const toPick = (uci: string): MovePick => ({
  kind: 'move',
  from: uci.slice(0, 2),
  to: uci.slice(2, 4),
});
