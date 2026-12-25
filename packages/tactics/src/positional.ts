import { CAMP_PRINCIPLES, type CampPrinciple, type StructureId } from '@sparring/shared';
import { Chess } from 'chess.js';
import {
  Board,
  fileOf,
  opposite,
  parseSquare,
  parseUciMove,
  rankOf,
  squareName,
  type Color,
  type Square,
} from './board.js';
import { positionFacts } from './facts.js';

export interface Structure {
  id: StructureId;
  /** The side the structure belongs to, when it is one-sided (the isolani's owner, the London player). */
  owner: Color;
}

export interface SideFacts {
  /** Knights and bishops that have not left their starting squares. */
  undeveloped: string[];
  castled: boolean;
  /** Castling rights left in the FEN. */
  canCastle: boolean;
  /** Own pawns on d4, e4, d5, e5. */
  centrePawns: string[];
  /** Attacks on d4, e4, d5, e5 by this side's pieces and pawns. */
  centreControl: number;
  isolated: string[];
  doubled: string[];
  passed: string[];
  halfOpenFiles: string[];
  rooksOnOpenFiles: string[];
  knightsOnRim: string[];
  /** Squares in the enemy half attacked by own pawns. */
  space: number;
  /** Pawn moves that attack an enemy pawn (levers), in SAN. Only for the side to move. */
  breaks: string[];
}

export interface PositionalFacts {
  structure: Structure | null;
  openFiles: string[];
  sides: Record<Color, SideFacts>;
}

const CENTRE = ['d4', 'e4', 'd5', 'e5'].map(parseSquare);
const HOME_MINORS: Record<Color, string[]> = {
  w: ['b1', 'g1', 'c1', 'f1'],
  b: ['b8', 'g8', 'c8', 'f8'],
};

const pawnFilesOf = (board: Board, color: Color) => board.pieces('p', color).map(fileOf);
const has = (board: Board, color: Color, square: string) => {
  const piece = board.pieceAt(parseSquare(square));
  return piece?.type === 'p' && piece.color === color;
};
const fileHasPawn = (board: Board, color: Color, file: string) =>
  pawnFilesOf(board, color).includes(file.charCodeAt(0) - 97);

function isPassed(board: Board, color: Color, square: Square): boolean {
  const forward = color === 'w' ? 1 : -1;
  return board.pieces('p', opposite(color)).every((enemy) => {
    if (Math.abs(fileOf(enemy) - fileOf(square)) > 1) return true;
    return (rankOf(enemy) - rankOf(square)) * forward <= 0;
  });
}

function sideFacts(
  board: Board,
  color: Color,
  castling: string,
  chess: Chess,
  visited: ReadonlySet<string>,
): SideFacts {
  const pawns = board.pieces('p', color);
  const files = pawns.map(fileOf);
  const count = (f: number) => files.filter((x) => x === f).length;
  const isolated = pawns.filter((s) => count(fileOf(s) - 1) === 0 && count(fileOf(s) + 1) === 0);
  const doubledFiles = [...new Set(files.filter((f) => count(f) > 1))];
  const enemyFiles = pawnFilesOf(board, opposite(color));
  const halfOpen = [...Array(8).keys()].filter((f) => count(f) === 0 && enemyFiles.includes(f));
  const open = [...Array(8).keys()].filter((f) => count(f) === 0 && !enemyFiles.includes(f));
  const king = positionFacts(board.fen()).kings[color];
  const enemyHalf = (s: Square) => (color === 'w' ? rankOf(s) >= 4 : rankOf(s) <= 3);
  const spaceSquares = new Set(
    pawns.flatMap((p) => board.attacks(p)).filter((s) => enemyHalf(s) && !board.pieceAt(s)),
  );
  const levers =
    board.turn === color
      ? chess
          .moves({ verbose: true })
          .filter((m) => m.piece === 'p' && !m.isCapture())
          .filter((m) => {
            const after = Board.fromFen(m.after);
            return after.attacks(parseSquare(m.to)).some((s) => {
              const target = after.pieceAt(s);
              return target?.type === 'p' && target.color !== color;
            });
          })
          .map((m) => m.san)
      : [];
  return {
    undeveloped: HOME_MINORS[color].filter((name) => {
      const piece = board.pieceAt(parseSquare(name));
      return (
        piece?.color === color && (piece.type === 'n' || piece.type === 'b') && !visited.has(name)
      );
    }),
    castled: king.castled,
    canCastle: color === 'w' ? /[KQ]/.test(castling) : /[kq]/.test(castling),
    centrePawns: CENTRE.filter((s) => {
      const piece = board.pieceAt(s);
      return piece?.type === 'p' && piece.color === color;
    }).map(squareName),
    centreControl: CENTRE.reduce((sum, s) => sum + board.attackers(color, s).length, 0),
    isolated: isolated.map(squareName),
    doubled: doubledFiles.map((f) => 'abcdefgh'[f]!),
    passed: pawns.filter((s) => isPassed(board, color, s)).map(squareName),
    halfOpenFiles: halfOpen.map((f) => 'abcdefgh'[f]!),
    rooksOnOpenFiles: board
      .pieces('r', color)
      .filter((s) => open.includes(fileOf(s)) || halfOpen.includes(fileOf(s)))
      .map(squareName),
    knightsOnRim: board
      .pieces('n', color)
      .filter((s) => fileOf(s) === 0 || fileOf(s) === 7)
      .map(squareName),
    space: spaceSquares.size,
    breaks: levers,
  };
}

/** The pawn structure, from the most specific to the most general. */
export function structureOf(fen: string): Structure | null {
  const board = Board.fromFen(fen);
  for (const owner of ['w', 'b'] as const) {
    const enemy = opposite(owner);
    const d = owner === 'w' ? 'd4' : 'd5';
    const c = owner === 'w' ? 'c4' : 'c5';
    if (
      has(board, owner, d) &&
      !fileHasPawn(board, owner, 'c') &&
      !fileHasPawn(board, owner, 'e')
    ) {
      if (!fileHasPawn(board, enemy, 'd')) return { id: 'iqp', owner };
    }
    if (
      has(board, owner, d) &&
      has(board, owner, c) &&
      !fileHasPawn(board, owner, 'b') &&
      !fileHasPawn(board, owner, 'e') &&
      !fileHasPawn(board, enemy, 'c') &&
      !fileHasPawn(board, enemy, 'd')
    ) {
      return { id: 'hanging-pawns', owner };
    }
  }
  if (
    has(board, 'w', 'd4') &&
    !fileHasPawn(board, 'w', 'c') &&
    has(board, 'b', 'd5') &&
    !fileHasPawn(board, 'b', 'e') &&
    fileHasPawn(board, 'b', 'c')
  ) {
    return { id: 'carlsbad', owner: 'w' };
  }
  if (
    has(board, 'w', 'e5') &&
    has(board, 'w', 'd4') &&
    has(board, 'b', 'd5') &&
    has(board, 'b', 'e6')
  ) {
    return { id: 'advance-chain', owner: 'w' };
  }
  if (
    has(board, 'w', 'e4') &&
    has(board, 'b', 'e5') &&
    (has(board, 'w', 'd3') || has(board, 'b', 'd6')) &&
    !has(board, 'w', 'd4') &&
    !has(board, 'b', 'd5')
  ) {
    return { id: 'closed-centre', owner: 'w' };
  }
  if (has(board, 'w', 'c4') && has(board, 'w', 'd4') && has(board, 'b', 'd5')) {
    if (has(board, 'b', 'c6') && has(board, 'b', 'e7')) return { id: 'slav', owner: 'b' };
    if (has(board, 'b', 'e6')) return { id: 'qgd', owner: 'b' };
  }
  if (
    has(board, 'w', 'd4') &&
    has(board, 'w', 'e3') &&
    has(board, 'w', 'c3') &&
    board.pieceAt(parseSquare('c1'))?.type !== 'b'
  ) {
    return { id: 'london', owner: 'w' };
  }
  for (const owner of ['w', 'b'] as const) {
    const enemy = opposite(owner);
    const [d, e] = owner === 'w' ? ['d4', 'e4'] : ['d5', 'e5'];
    const enemyCentre = ['d4', 'e4', 'd5', 'e5'].some((s) => has(board, enemy, s));
    if (has(board, owner, d) && has(board, owner, e) && !enemyCentre) {
      return { id: 'big-centre', owner };
    }
  }
  return null;
}

/**
 * `history` is the game's moves in UCI up to the position: a piece that came back to a starting
 * square is developed all the same.
 */
export function positionalFacts(fen: string, history: readonly string[] = []): PositionalFacts {
  const visited = new Set(history.flatMap((uci) => [uci.slice(0, 2), uci.slice(2, 4)]));
  const board = Board.fromFen(fen);
  const chess = new Chess(fen);
  const castling = fen.split(' ')[2] ?? '-';
  const white = pawnFilesOf(board, 'w');
  const black = pawnFilesOf(board, 'b');
  return {
    structure: structureOf(fen),
    openFiles: [...Array(8).keys()]
      .filter((f) => !white.includes(f) && !black.includes(f))
      .map((f) => 'abcdefgh'[f]!),
    sides: {
      w: sideFacts(board, 'w', castling, chess, visited),
      b: sideFacts(board, 'b', castling, chess, visited),
    },
  };
}

/**
 * The general chess principles a move follows or breaks.
 * `history` is the game's earlier moves in UCI, used to tell the opening and a piece moved twice in it.
 */
export function movePrinciples(
  fen: string,
  uci: string,
  history: readonly string[] = [],
): CampPrinciple[] {
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return [];
  }
  const color = move.color;
  const before = positionalFacts(fen, history).sides[color];
  const after = positionalFacts(move.after, [...history, uci]).sides[color];
  const { from, to } = parseUciMove(uci);
  const boardBefore = Board.fromFen(fen);
  const boardAfter = Board.fromFen(move.after);
  const opening = before.undeveloped.length > 0;
  const tags = new Set<CampPrinciple>();

  if ((move.piece === 'n' || move.piece === 'b') && HOME_MINORS[color].includes(move.from)) {
    tags.add('develops');
  }
  if (move.isKingsideCastle() || move.isQueensideCastle()) tags.add('castles');
  else if (
    move.piece === 'k' &&
    !new Chess(fen).inCheck() &&
    !positionFacts(fen).kings[color].castled &&
    chess
      .board()
      .flat()
      .filter((p) => p?.type === 'q').length >= 2
  ) {
    tags.add('king-walk');
  }
  if (
    move.piece === 'p' &&
    ['d', 'e'].includes(move.to[0]!) &&
    ['3', '4', '5', '6'].includes(move.to[1]!)
  ) {
    tags.add('centre-pawn');
  }
  if (after.centreControl > before.centreControl) tags.add('contests-centre');
  if (move.piece === 'p' && !move.isCapture() && before.breaks.includes(move.san)) {
    tags.add('pawn-break');
  }
  if (move.piece === 'r' && after.rooksOnOpenFiles.includes(move.to)) tags.add('rook-open-file');
  if (move.piece === 'n' && !move.isCapture() && (fileOf(to) === 0 || fileOf(to) === 7)) {
    tags.add('knight-rim');
  }
  if (opening && move.piece === 'q' && !move.isCapture() && before.undeveloped.length >= 2) {
    tags.add('early-queen');
  }
  if (
    opening &&
    !move.isCapture() &&
    move.piece !== 'p' &&
    move.piece !== 'k' &&
    history.some((earlier) => earlier.slice(2, 4) === move.from) &&
    boardBefore.attackers(opposite(color), from).length === 0
  ) {
    tags.add('same-piece-twice');
  }
  const hitsPiece = boardAfter.attacks(to).some((s) => {
    const target = boardAfter.pieceAt(s);
    return target !== null && target.color !== color && target.type !== 'p';
  });
  const bishop = boardBefore.pieceAt(
    parseSquare(`${move.from[0] === 'b' ? 'c' : 'f'}${color === 'w' ? 1 : 8}`),
  );
  const fianchetto =
    ['b', 'g'].includes(move.from[0]!) &&
    Math.abs(rankOf(to) - rankOf(from)) === 1 &&
    bishop?.type === 'b' &&
    bishop.color === color;
  if (
    move.piece === 'p' &&
    ['a', 'b', 'g', 'h'].includes(move.from[0]!) &&
    opening &&
    !move.isCapture() &&
    !hitsPiece &&
    !fianchetto
  ) {
    tags.add('flank-pawn');
  }
  const kingBefore = positionFacts(fen).kings[color];
  const kingAfter = positionFacts(move.after).kings[color];
  if (move.piece === 'p' && kingBefore.castled && kingAfter.pawnShield < kingBefore.pawnShield) {
    tags.add('weakens-king');
  }
  if (after.isolated.length > before.isolated.length) tags.add('creates-isolated');
  if (after.doubled.length > before.doubled.length) tags.add('creates-doubled');
  return CAMP_PRINCIPLES.filter((p) => tags.has(p));
}
