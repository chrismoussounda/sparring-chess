import { Board, opposite, parseUciMove, type Color, type Move, type PieceType } from '../board.js';

export interface LineNode {
  /** Null for the starting node of a line whose previous move is unknown. */
  move: Move | null;
  /** Position after the move. */
  board: Board;
  /** Position before the move. */
  parent: Board;
}

/**
 * A line in the Lichess puzzle layout: `nodes[0]` is the opponent's move that sets the puzzle,
 * then the solver (`pov`) and the opponent alternate, so the solver's moves have odd indices.
 */
export interface Line {
  pov: Color;
  nodes: LineNode[];
  /** Engine evaluation in centipawns for the solver, when known. */
  cp?: number;
}

/** A Lichess puzzle: the first move is the opponent's, the solver is the side that answers it. */
export function puzzleLine(fen: string, uciMoves: readonly string[], cp?: number): Line {
  const root = Board.fromFen(fen);
  const nodes: LineNode[] = [];
  let board = root;
  for (const uci of uciMoves) {
    const move = parseUciMove(uci);
    const next = board.play(move);
    nodes.push({ move, board: next, parent: board });
    board = next;
  }
  return { pov: opposite(root.turn), nodes, ...(cp !== undefined && { cp }) };
}

/**
 * A line played by the side to move in `fen`, such as an engine's best line. The opponent's
 * previous move is unknown, so the starting node carries no move.
 */
export function playerLine(fen: string, uciMoves: readonly string[], cp?: number): Line {
  const root = Board.fromFen(fen);
  const tail = puzzleLine(fen, uciMoves);
  return {
    pov: root.turn,
    nodes: [{ move: null, board: root, parent: root }, ...tail.nodes],
    ...(cp !== undefined && { cp }),
  };
}

export const movedPieceType = (node: LineNode): PieceType =>
  node.move ? (node.board.pieceAt(node.move.to)?.type ?? 'p') : 'p';
