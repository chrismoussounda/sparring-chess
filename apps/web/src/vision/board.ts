import { captureFen, legalDests, placement, riderMoves, sideOf, type Side } from '@sparring/shared';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import { arrow, circle } from '../components/board/shapes.js';
import type { VisionRun } from './run.js';

export interface VisionBoard {
  fen: string;
  orientation: Side;
  turn: Side;
  movable: Side | undefined;
  dests: Map<string, string[]>;
  check: boolean;
  shapes: DrawShape[];
}

export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

const still = (fen: string, shapes: DrawShape[] = []): VisionBoard => ({
  fen,
  orientation: 'white',
  turn: 'white',
  movable: undefined,
  dests: new Map(),
  check: false,
  shapes,
});

/** `live` is false before the start and once time is up: the board then takes no moves. */
export function visionBoard(run: VisionRun | null, live: boolean): VisionBoard {
  if (!run) return still(EMPTY_FEN);
  const { round } = run;
  switch (round.kind) {
    case 'find':
    case 'colour':
      return still(EMPTY_FEN);
    case 'name':
      return still(EMPTY_FEN, [circle(round.square, 'green')]);
    case 'route':
    case 'capture': {
      const at = run.at!;
      const piece = round.kind === 'route' ? 'n' : round.piece;
      const pawns =
        round.kind === 'capture' ? round.pawns.filter((p) => !run.taken.includes(p)) : [];
      const fen =
        round.kind === 'route'
          ? `${placement(new Map([[at, 'N']]))} w - - 0 1`
          : captureFen(piece, at, pawns);
      return {
        ...still(fen, round.kind === 'route' ? [circle(round.to, 'green')] : []),
        movable: live ? 'white' : undefined,
        dests: live ? new Map([[at, riderMoves(piece, at, new Set(pawns))]]) : new Map(),
      };
    }
    case 'checks':
    case 'attacked':
    case 'read':
    case 'write': {
      const chess = new Chess(round.fen);
      const turn = sideOf(chess.turn());
      const shapes =
        round.kind === 'write'
          ? [arrow(round.uci, 'blue')]
          : round.kind === 'read'
            ? []
            : round.kind === 'checks'
              ? [
                  ...run.found.map((uci) => arrow(uci, 'green')),
                  ...(run.miss ? [arrow(run.miss, 'red')] : []),
                ]
              : [
                  ...run.found.map((square) => circle(square, 'green')),
                  ...(run.miss ? [circle(run.miss, 'red')] : []),
                ];
      const movable = live && (round.kind === 'checks' || round.kind === 'read') ? turn : undefined;
      return {
        fen: round.fen,
        orientation: turn,
        turn,
        movable,
        dests: movable ? legalDests(chess) : new Map(),
        check: false,
        shapes,
      };
    }
  }
}
