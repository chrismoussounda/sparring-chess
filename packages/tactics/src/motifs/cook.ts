// Port of lichess-puzzler's tagger/cook.py (AGPL-3.0, https://github.com/ornicar/lichess-puzzler).
// Each check keeps the original's logic, quirks included, so tags match the Lichess puzzle themes.
import {
  attackedOpponentSquares,
  attackerPieces,
  isHanging,
  isInBadSpot,
  isTrapped,
  KING_VALUES,
  materialDiff,
  pieceValue,
  RAY_PIECES,
} from '../attacks.js';
import {
  between,
  collinear as onOneLine,
  distance,
  fileOf,
  opposite,
  parseSquare,
  rankOf,
  squareAt,
  type Board,
  type Move,
  type PieceType,
  type Square,
} from '../board.js';
import { movedPieceType, type Line, type LineNode } from './line.js';

export const MOTIFS = [
  'mate',
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'mateIn4',
  'mateIn5',
  'smotheredMate',
  'backRankMate',
  'anastasiaMate',
  'hookMate',
  'arabianMate',
  'bodenMate',
  'doubleBishopMate',
  'dovetailMate',
  'crushing',
  'advantage',
  'equality',
  'attraction',
  'deflection',
  'overloading',
  'advancedPawn',
  'doubleCheck',
  'quietMove',
  'defensiveMove',
  'sacrifice',
  'xRayAttack',
  'fork',
  'hangingPiece',
  'trappedPiece',
  'discoveredAttack',
  'exposedKing',
  'skewer',
  'collinearMove',
  'interference',
  'intermezzo',
  'pin',
  'attackingF2F7',
  'clearance',
  'enPassant',
  'castling',
  'promotion',
  'underPromotion',
  'capturingDefender',
  'pawnEndgame',
  'queenEndgame',
  'rookEndgame',
  'bishopEndgame',
  'knightEndgame',
  'queenRookEndgame',
  'kingsideAttack',
  'queensideAttack',
  'oneMove',
  'short',
  'long',
  'veryLong',
] as const;
export type Motif = (typeof MOTIFS)[number];

// Like Lichess's dashboard, a mate's length says how the line ends, not a tactic to train.
export const OUTCOME_MOTIFS: ReadonlySet<string> = new Set<Motif>([
  'mate',
  'mateIn1',
  'mateIn2',
  'mateIn3',
  'mateIn4',
  'mateIn5',
  'crushing',
  'advantage',
  'equality',
  'oneMove',
  'short',
  'long',
  'veryLong',
]);

// These say what kind of move the line starts with, not which tactic wins: no weakness or lesson.
export const PLAIN_MOTIFS: ReadonlySet<string> = new Set<Motif>([
  'castling',
  'quietMove',
  'defensiveMove',
  'enPassant',
]);

// These name the material left on the board, so a line and its refutation share them.
export const ENDGAME_MOTIFS: ReadonlySet<string> = new Set<Motif>([
  'pawnEndgame',
  'queenEndgame',
  'rookEndgame',
  'bishopEndgame',
  'knightEndgame',
  'queenRookEndgame',
]);

export const isIdeaMotif = (motif: string) =>
  !OUTCOME_MOTIFS.has(motif) && !PLAIN_MOTIFS.has(motif) && !ENDGAME_MOTIFS.has(motif);

/** python-chess piece type numbers; the original compares a piece value with one of these. */
const PIECE_TYPE_NUMBER: Record<PieceType, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const F2 = parseSquare('f2');
const F7 = parseSquare('f7');

const playerIndexes = (line: Line) => line.nodes.map((_, i) => i).filter((i) => i % 2 === 1);
const opponentIndexes = (line: Line) => line.nodes.map((_, i) => i).filter((i) => i % 2 === 0);
const moveOf = (node: LineNode): Move => node.move ?? { from: -1, to: -1 };
const isCapture = (node: LineNode) => !!node.move && node.parent.isCapture(node.move);
const isKingMove = (node: LineNode) => !!node.move && movedPieceType(node) === 'k';
const isCastling = (node: LineNode) =>
  isKingMove(node) && distance(moveOf(node).from, moveOf(node).to) > 1;
const lastNode = (line: Line) => line.nodes[line.nodes.length - 1]!;
const value = (type: PieceType) => pieceValue(type);

function isAdvancedPawnMove(node: LineNode): boolean {
  if (!node.move) return false;
  if (node.move.promotion) return true;
  if (movedPieceType(node) !== 'p') return false;
  const rank = rankOf(node.move.to);
  return node.board.turn === 'w' ? rank < 3 : rank > 4;
}

function isVeryAdvancedPawnMove(node: LineNode): boolean {
  if (!isAdvancedPawnMove(node)) return false;
  const rank = rankOf(moveOf(node).to);
  return node.board.turn === 'w' ? rank < 2 : rank > 5;
}

/** python-chess `SquareSet.pop()` returns the lowest square; a1 (0) is falsy in Python. */
function firstDefender(board: Board, color: 'w' | 'b', square: Square): Square | null {
  const defenders = board.attackers(color, square);
  if (defenders.length === 0) return null;
  const lowest = Math.min(...defenders);
  return lowest === 0 ? null : lowest;
}

function mateIn(line: Line): Motif | null {
  if (!lastNode(line).board.isCheckmate()) return null;
  const moves = Math.floor(line.nodes.length / 2);
  return (['mateIn1', 'mateIn2', 'mateIn3', 'mateIn4'] as const)[moves - 1] ?? 'mateIn5';
}

function advancedPawn(line: Line) {
  return playerIndexes(line).some((i) => isVeryAdvancedPawnMove(line.nodes[i]!));
}

function doubleCheck(line: Line) {
  return playerIndexes(line).some((i) => line.nodes[i]!.board.checkers().length > 1);
}

function sacrifice(line: Line) {
  const diffs = line.nodes.map((n) => materialDiff(n.board, line.pov));
  const initial = diffs[0]!;
  for (const i of playerIndexes(line).slice(1)) {
    if (diffs[i]! - initial <= -2) {
      return !opponentIndexes(line)
        .slice(1)
        .some((j) => line.nodes[j]!.move?.promotion);
    }
  }
  return false;
}

function xRay(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    if (!isCapture(node)) continue;
    const prevOp = line.nodes[i - 1]!;
    if (moveOf(prevOp).to !== moveOf(node).to || movedPieceType(prevOp) === 'k') continue;
    const prevPl = line.nodes[i - 2]!;
    if (moveOf(prevPl).to !== moveOf(prevOp).to) continue;
    if (between(moveOf(node).from, moveOf(node).to).includes(moveOf(prevOp).from)) return true;
  }
  return false;
}

function fork(line: Line) {
  for (const i of playerIndexes(line).slice(0, -1)) {
    const node = line.nodes[i]!;
    const board = node.board;
    const to = moveOf(node).to;
    if (isInBadSpot(board, to)) continue;
    let count = 0;
    for (const { piece, square } of attackedOpponentSquares(board, to, line.pov)) {
      if (piece.type === 'p') continue;
      if (
        KING_VALUES[piece.type] > KING_VALUES[movedPieceType(node)] ||
        (isHanging(board, piece, square) &&
          !board.attackers(opposite(line.pov), to).includes(square))
      ) {
        count++;
      }
    }
    if (count > 1) return true;
  }
  return false;
}

function hangingPiece(line: Line) {
  const first = line.nodes[0]!;
  const second = line.nodes[1];
  if (!second) return false;
  const to = moveOf(second).to;
  const captured = first.board.pieceAt(to);
  if (first.board.isCheck() && (!captured || captured.type === 'p')) return false;
  if (captured && captured.type !== 'p' && isHanging(first.board, captured, to)) {
    const opMove = first.move;
    const opCapture = opMove ? first.parent.pieceAt(opMove.to) : null;
    if (opCapture && value(opCapture.type) >= value(captured.type) && opMove?.to === to)
      return false;
    if (line.nodes.length < 4) return true;
    if (materialDiff(line.nodes[3]!.board, line.pov) >= materialDiff(second.board, line.pov))
      return true;
  }
  return false;
}

function trappedPiece(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    let square = moveOf(node).to;
    const captured = node.parent.pieceAt(square);
    if (captured && captured.type !== 'p') {
      const prev = line.nodes[i - 1]!;
      if (moveOf(prev).to === square) square = moveOf(prev).from;
      if (isTrapped(prev.parent, square)) return true;
    }
  }
  return false;
}

function discoveredCheck(line: Line) {
  return playerIndexes(line).some((i) => {
    const node = line.nodes[i]!;
    const checkers = node.board.checkers();
    return checkers.length > 0 && !checkers.includes(moveOf(node).to);
  });
}

function discoveredAttack(line: Line) {
  if (discoveredCheck(line)) return true;
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    if (!isCapture(node)) continue;
    const { from, to } = moveOf(node);
    if (moveOf(line.nodes[i - 1]!).to === to) return false;
    const prev = line.nodes[i - 2]!;
    const prevMove = moveOf(prev);
    if (
      between(from, to).includes(prevMove.from) &&
      to !== prevMove.to &&
      from !== prevMove.to &&
      !isCastling(prev)
    ) {
      return true;
    }
  }
  return false;
}

function quietMove(line: Line) {
  return line.nodes.some((node, i) => {
    if (!node.move) return false;
    return (
      node.board.turn !== line.pov &&
      i < line.nodes.length - 1 &&
      !node.board.isCheck() &&
      !node.parent.isCheck() &&
      !isCapture(node) &&
      attackedOpponentSquares(node.board, node.move.to, line.pov).length === 0 &&
      !isAdvancedPawnMove(node) &&
      movedPieceType(node) !== 'k'
    );
  });
}

function defensiveMove(line: Line) {
  const beforeLast = line.nodes[line.nodes.length - 2];
  if (!beforeLast || beforeLast.board.legalMoves().length < 3) return false;
  const node = lastNode(line);
  if (node.board.isCheck() || isCapture(node)) return false;
  if (attackedOpponentSquares(node.board, moveOf(node).to, line.pov).length > 0) return false;
  return !isAdvancedPawnMove(node);
}

function checkEscape(line: Line) {
  for (const i of playerIndexes(line)) {
    const node = line.nodes[i]!;
    if (node.board.isCheck() || isCapture(node)) return false;
    if (node.parent.legalMoves().length < 3) return false;
    if (node.parent.isCheck()) return true;
  }
  return false;
}

function attraction(line: Line) {
  for (let i = 1; i < line.nodes.length; i++) {
    const node = line.nodes[i]!;
    if (node.board.turn === line.pov) continue;
    const firstMoveTo = moveOf(node).to;
    const reply = line.nodes[i + 1];
    if (!reply || moveOf(reply).to !== firstMoveTo) continue;
    const attracted = movedPieceType(reply);
    if (!['k', 'q', 'r'].includes(attracted)) continue;
    const attractedTo = moveOf(reply).to;
    const next = line.nodes[i + 2];
    if (!next) continue;
    if (next.board.attackers(line.pov, attractedTo).includes(moveOf(next).to)) {
      if (attracted === 'k') return true;
      const n3 = line.nodes[i + 4];
      if (n3 && moveOf(n3).to === attractedTo) return true;
    }
  }
  return false;
}

function deflection(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const move = moveOf(node);
    const captured = node.parent.pieceAt(move.to);
    if (!captured && !move.promotion) continue;
    if (captured && KING_VALUES[captured.type] > KING_VALUES[movedPieceType(node)]) continue;
    const square = move.to;
    const prevOp = moveOf(line.nodes[i - 1]!);
    const grandpa = line.nodes[i - 2]!;
    const prevPlayer = moveOf(grandpa);
    const prevPlayerCapture = grandpa.parent.pieceAt(prevPlayer.to);
    const opAttacks = grandpa.board.attacks(prevOp.from);
    if (
      (!prevPlayerCapture ||
        value(prevPlayerCapture.type) < PIECE_TYPE_NUMBER[movedPieceType(grandpa)]) &&
      square !== prevOp.to &&
      square !== prevPlayer.to &&
      (prevOp.to === prevPlayer.to || grandpa.board.isCheck()) &&
      (opAttacks.includes(square) ||
        (!!move.promotion &&
          fileOf(move.to) === fileOf(prevOp.from) &&
          opAttacks.includes(move.from))) &&
      !node.parent.attacks(prevOp.to).includes(square)
    ) {
      return true;
    }
  }
  return false;
}

function exposedKing(line: Line) {
  const board = line.nodes[0]!.board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  const relativeRank = line.pov === 'w' ? rankOf(king) : 7 - rankOf(king);
  if (relativeRank < 5) return false;
  const forward = line.pov === 'w' ? -1 : 1;
  const file = fileOf(king);
  const rank = rankOf(king);
  const shield = [squareAt(file, rank + forward)];
  if (file > 0) shield.push(squareAt(file - 1, rank), squareAt(file - 1, rank + forward));
  if (file < 7) shield.push(squareAt(file + 1, rank), squareAt(file + 1, rank + forward));
  const hasPawn = shield.some((s) => {
    const piece = board.pieceAt(s);
    return piece?.type === 'p' && piece.color !== line.pov;
  });
  if (hasPawn) return false;
  return playerIndexes(line)
    .slice(1, -1)
    .some((i) => line.nodes[i]!.board.isCheck());
}

function skewer(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const prev = line.nodes[i - 1]!;
    const { from, to } = moveOf(node);
    const capture = prev.board.pieceAt(to);
    if (!capture || !RAY_PIECES.includes(movedPieceType(node)) || node.board.isCheckmate())
      continue;
    const opMove = moveOf(prev);
    if (opMove.to === to || !between(from, to).includes(opMove.from)) continue;
    if (
      KING_VALUES[movedPieceType(prev)] > KING_VALUES[capture.type] &&
      isInBadSpot(prev.board, to)
    ) {
      return true;
    }
  }
  return false;
}

function selfInterference(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const square = moveOf(node).to;
    const capture = node.parent.pieceAt(square);
    if (!capture || !isHanging(node.parent, capture, square)) continue;
    const initBoard = line.nodes[i - 2]!.board;
    const defender = firstDefender(initBoard, capture.color, square);
    const defenderPiece = defender !== null ? initBoard.pieceAt(defender) : null;
    if (defender !== null && defenderPiece && RAY_PIECES.includes(defenderPiece.type)) {
      const opMove = line.nodes[i - 1]!.move;
      if (opMove && between(square, defender).includes(opMove.to)) return true;
    }
  }
  return false;
}

function interference(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const square = moveOf(node).to;
    const capture = node.parent.pieceAt(square);
    if (
      !capture ||
      square === moveOf(line.nodes[i - 1]!).to ||
      !isHanging(node.parent, capture, square)
    ) {
      continue;
    }
    const initBoard = line.nodes[i - 3]!.board;
    const defender = firstDefender(initBoard, capture.color, square);
    const defenderPiece = defender !== null ? initBoard.pieceAt(defender) : null;
    if (defender !== null && defenderPiece && RAY_PIECES.includes(defenderPiece.type)) {
      const interfering = line.nodes[i - 2]!.move;
      if (interfering && between(square, defender).includes(interfering.to)) return true;
    }
  }
  return false;
}

function intermezzo(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    if (!isCapture(node)) continue;
    const captureMove = moveOf(node);
    const captureSquare = captureMove.to;
    const opNode = line.nodes[i - 1]!;
    const prevPov = line.nodes[i - 2]!;
    if (!prevPov.board.attackers(opposite(line.pov), captureSquare).includes(moveOf(opNode).from)) {
      if (moveOf(prevPov).to !== captureSquare) {
        const prevOp = line.nodes[i - 3]!;
        return (
          !!prevOp.move &&
          prevOp.move.to === captureSquare &&
          isCapture(prevOp) &&
          prevOp.board.isLegal(captureMove)
        );
      }
    }
  }
  return false;
}

function pinPreventsAttack(line: Line) {
  for (const i of playerIndexes(line)) {
    const board = line.nodes[i]!.board;
    for (const [square, piece] of board.pieceMap()) {
      if (piece.color === line.pov) continue;
      const pinDir = board.pin(piece.color, square);
      if (!pinDir) continue;
      for (const attack of board.attacks(square)) {
        const attacked = board.pieceAt(attack);
        if (
          attacked &&
          attacked.color === line.pov &&
          !pinDir.includes(attack) &&
          (KING_VALUES[attacked.type] > KING_VALUES[piece.type] ||
            isHanging(board, attacked, attack))
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function pinPreventsEscape(line: Line) {
  for (const i of playerIndexes(line)) {
    const board = line.nodes[i]!.board;
    for (const [pinnedSquare, pinned] of board.pieceMap()) {
      if (pinned.color === line.pov) continue;
      const pinDir = board.pin(pinned.color, pinnedSquare);
      if (!pinDir) continue;
      for (const attackerSquare of board.attackers(line.pov, pinnedSquare)) {
        if (!pinDir.includes(attackerSquare)) continue;
        const attacker = board.pieceAt(attackerSquare)!;
        if (value(pinned.type) > value(attacker.type)) return true;
        if (
          isHanging(board, pinned, pinnedSquare) &&
          !board.attackers(opposite(line.pov), attackerSquare).includes(pinnedSquare) &&
          board.pseudoLegalMovesFrom(pinnedSquare).some((m) => !pinDir.includes(m.to))
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function attackingF2F7(line: Line) {
  for (const i of playerIndexes(line)) {
    const node = line.nodes[i]!;
    const square = moveOf(node).to;
    if (node.parent.pieceAt(square) && (square === F2 || square === F7)) {
      const king = node.board.pieceAt(parseSquare(square === F7 ? 'e8' : 'e1'));
      return king?.type === 'k' && king.color !== line.pov;
    }
  }
  return false;
}

function sideAttack(line: Line, cornerFile: number, kingFiles: number[], minPieces: number) {
  const backRank = line.pov === 'w' ? 7 : 0;
  const initBoard = line.nodes[0]!.board;
  const king = initBoard.king(opposite(line.pov));
  if (
    !king ||
    rankOf(king) !== backRank ||
    !kingFiles.includes(fileOf(king)) ||
    initBoard.pieceMap().length < minPieces ||
    !playerIndexes(line).some((i) => line.nodes[i]!.board.isCheck())
  ) {
    return false;
  }
  let score = 0;
  const corner = squareAt(cornerFile, backRank);
  for (const i of playerIndexes(line)) {
    const node = line.nodes[i]!;
    const cornerDistance = distance(corner, moveOf(node).to);
    if (node.board.isCheck()) score++;
    if (isCapture(node) && cornerDistance <= 3) score++;
    else if (cornerDistance >= 5) score--;
  }
  return score >= 2;
}

function clearance(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const { from, to } = moveOf(node);
    if (node.parent.pieceAt(to)) continue;
    const piece = node.board.pieceAt(to);
    if (!piece || !RAY_PIECES.includes(piece.type)) continue;
    const prev = line.nodes[i - 2]!;
    const prevMove = moveOf(prev);
    if (
      !prevMove.promotion &&
      prevMove.to !== from &&
      prevMove.to !== to &&
      !node.parent.isCheck() &&
      (!node.board.isCheck() || movedPieceType(line.nodes[i - 1]!) !== 'k') &&
      (prevMove.from === to || between(from, to).includes(prevMove.from)) &&
      (!prev.parent.pieceAt(prevMove.to) || isInBadSpot(prev.board, prevMove.to))
    ) {
      return true;
    }
  }
  return false;
}

function enPassant(line: Line) {
  return playerIndexes(line).some((i) => {
    const node = line.nodes[i]!;
    const { from, to } = moveOf(node);
    return movedPieceType(node) === 'p' && fileOf(from) !== fileOf(to) && !node.parent.pieceAt(to);
  });
}

function collinearMove(line: Line) {
  for (const i of playerIndexes(line)) {
    const node = line.nodes[i]!;
    if (!RAY_PIECES.includes(movedPieceType(node)) || isCapture(node)) continue;
    const prevBoard = node.parent;
    const { from, to } = moveOf(node);
    for (const square of prevBoard.attacks(from)) {
      const piece = prevBoard.pieceAt(square);
      if (!piece || piece.color === line.pov || !RAY_PIECES.includes(piece.type)) continue;
      if (!onOneLine(from, square, to)) continue;
      const orthogonal = rankOf(from) === rankOf(square) || fileOf(from) === fileOf(square);
      if (orthogonal && piece.type === 'b') continue;
      if (!orthogonal && piece.type === 'r') continue;
      if (prevBoard.isLegal({ from, to: square })) return true;
    }
  }
  return false;
}

function castling(line: Line) {
  return playerIndexes(line).some((i) => isCastling(line.nodes[i]!));
}

function promotion(line: Line) {
  return playerIndexes(line).some((i) => !!line.nodes[i]!.move?.promotion);
}

function underPromotion(line: Line) {
  for (const i of playerIndexes(line)) {
    const node = line.nodes[i]!;
    const promoted = node.move?.promotion;
    if (node.board.isCheckmate()) return promoted === 'n';
    if (promoted && promoted !== 'q') return true;
  }
  return false;
}

function capturingDefender(line: Line) {
  for (const i of playerIndexes(line).slice(1)) {
    const node = line.nodes[i]!;
    const move = moveOf(node);
    const capture = node.parent.pieceAt(move.to);
    const moved = movedPieceType(node);
    if (
      node.board.isCheckmate() ||
      (capture &&
        moved !== 'k' &&
        value(capture.type) <= value(moved) &&
        isHanging(node.parent, capture, move.to) &&
        moveOf(line.nodes[i - 1]!).to !== move.to)
    ) {
      const prev = line.nodes[i - 2]!;
      const prevMove = moveOf(prev);
      if (!prev.board.isCheck() && prevMove.to !== move.from) {
        const initBoard = prev.parent;
        const defender = initBoard.pieceAt(prevMove.to);
        if (
          defender &&
          initBoard.attackers(defender.color, move.to).includes(prevMove.to) &&
          !initBoard.isCheck()
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function backRankMate(line: Line) {
  const board = lastNode(line).board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  const backRank = line.pov === 'w' ? 7 : 0;
  if (!board.isCheckmate() || rankOf(king) !== backRank) return false;
  const forward = line.pov === 'w' ? -8 : 8;
  const squares = [king + forward];
  if (fileOf(king) < 7) squares.push(king + forward + 1);
  if (fileOf(king) > 0) squares.push(king + forward - 1);
  for (const square of squares) {
    const piece = board.pieceAt(square);
    if (!piece || piece.color === line.pov || board.attackers(line.pov, square).length > 0)
      return false;
  }
  return board.checkers().some((s) => rankOf(s) === backRank);
}

function anastasiaMate(line: Line) {
  const node = lastNode(line);
  const board = node.board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  if (![0, 7].includes(fileOf(king)) || [0, 7].includes(rankOf(king))) return false;
  if (fileOf(moveOf(node).to) !== fileOf(king) || !['q', 'r'].includes(movedPieceType(node)))
    return false;
  const inward = fileOf(king) === 0 ? 1 : -1;
  const blocker = board.pieceAt(king + inward);
  if (!blocker || blocker.color === line.pov) return false;
  const knight = board.pieceAt(king + 3 * inward);
  return knight?.color === line.pov && knight.type === 'n';
}

function hookMate(line: Line) {
  const node = lastNode(line);
  const board = node.board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  const to = moveOf(node).to;
  if (movedPieceType(node) !== 'r' || distance(to, king) !== 1) return false;
  for (const rookDefender of board.attackers(line.pov, to)) {
    const defender = board.pieceAt(rookDefender);
    if (defender?.type !== 'n' || distance(rookDefender, king) !== 1) continue;
    for (const knightDefender of board.attackers(line.pov, rookDefender)) {
      if (board.pieceAt(knightDefender)?.type === 'p') return true;
    }
  }
  return false;
}

function arabianMate(line: Line) {
  const node = lastNode(line);
  const board = node.board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  const to = moveOf(node).to;
  if (
    ![0, 7].includes(fileOf(king)) ||
    ![0, 7].includes(rankOf(king)) ||
    movedPieceType(node) !== 'r' ||
    distance(to, king) !== 1
  ) {
    return false;
  }
  return board.attackers(line.pov, to).some((s) => {
    return (
      board.pieceAt(s)?.type === 'n' &&
      Math.abs(rankOf(s) - rankOf(king)) === 2 &&
      Math.abs(fileOf(s) - fileOf(king)) === 2
    );
  });
}

function bodenOrDoubleBishopMate(line: Line): Motif | null {
  const board = lastNode(line).board;
  const king = board.king(opposite(line.pov));
  if (king === null) return null;
  const bishops = board.pieces('b', line.pov);
  if (bishops.length < 2) return null;
  for (let square = 0; square < 64; square++) {
    if (distance(square, king) >= 2) continue;
    if (!attackerPieces(board, line.pov, square).every((p) => p.type === 'b')) return null;
  }
  return fileOf(bishops[0]!) < fileOf(king) === fileOf(bishops[1]!) > fileOf(king)
    ? 'bodenMate'
    : 'doubleBishopMate';
}

function dovetailMate(line: Line) {
  const node = lastNode(line);
  const board = node.board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  if ([0, 7].includes(fileOf(king)) || [0, 7].includes(rankOf(king))) return false;
  const queen = moveOf(node).to;
  if (
    movedPieceType(node) !== 'q' ||
    fileOf(queen) === fileOf(king) ||
    rankOf(queen) === rankOf(king) ||
    distance(queen, king) > 1
  ) {
    return false;
  }
  for (let square = 0; square < 64; square++) {
    if (distance(square, king) !== 1 || square === queen) continue;
    const attackers = board.attackers(line.pov, square);
    if (attackers.length === 1 && attackers[0] === queen) {
      if (board.pieceAt(square)) return false;
    } else if (attackers.length > 0) {
      return false;
    }
  }
  return true;
}

function pieceEndgame(line: Line, type: PieceType) {
  return line.nodes.slice(0, 2).every(({ board }) => {
    const pieces = board.pieceMap().map(([, p]) => p.type);
    return pieces.includes(type) && pieces.every((p) => p === 'k' || p === 'p' || p === type);
  });
}

function queenRookEndgame(line: Line) {
  return line.nodes.slice(0, 2).every(({ board }) => {
    const pieces = board.pieceMap().map(([, p]) => p.type);
    return (
      pieces.filter((p) => p === 'q').length === 1 &&
      pieces.includes('r') &&
      pieces.every((p) => ['q', 'r', 'p', 'k'].includes(p))
    );
  });
}

function smotheredMate(line: Line) {
  const board = lastNode(line).board;
  const king = board.king(opposite(line.pov));
  if (king === null) return false;
  for (const checker of board.checkers()) {
    if (board.pieceAt(checker)?.type !== 'n') continue;
    for (let square = 0; square < 64; square++) {
      if (distance(square, king) !== 1) continue;
      const blocker = board.pieceAt(square);
      if (!blocker || blocker.color === line.pov) return false;
    }
    return true;
  }
  return false;
}

/** The Lichess puzzle themes of a line (see `Line` for the layout it expects). */
export function cook(line: Line): Motif[] {
  if (line.nodes.length < 2) return [];
  const tags: Motif[] = [];

  const mate = mateIn(line);
  if (mate) {
    tags.push(mate, 'mate');
    if (smotheredMate(line)) tags.push('smotheredMate');
    else if (backRankMate(line)) tags.push('backRankMate');
    else if (anastasiaMate(line)) tags.push('anastasiaMate');
    else if (hookMate(line)) tags.push('hookMate');
    else if (arabianMate(line)) tags.push('arabianMate');
    else {
      const bishops = bodenOrDoubleBishopMate(line);
      if (bishops) tags.push(bishops);
      else if (dovetailMate(line)) tags.push('dovetailMate');
    }
  } else if (line.cp !== undefined) {
    tags.push(line.cp > 600 ? 'crushing' : line.cp > 200 ? 'advantage' : 'equality');
  }

  if (attraction(line)) tags.push('attraction');
  if (deflection(line)) tags.push('deflection');
  if (advancedPawn(line)) tags.push('advancedPawn');
  if (doubleCheck(line)) tags.push('doubleCheck');
  if (quietMove(line)) tags.push('quietMove');
  if (defensiveMove(line) || checkEscape(line)) tags.push('defensiveMove');
  if (sacrifice(line)) tags.push('sacrifice');
  if (xRay(line)) tags.push('xRayAttack');
  if (fork(line)) tags.push('fork');
  if (hangingPiece(line)) tags.push('hangingPiece');
  if (trappedPiece(line)) tags.push('trappedPiece');
  if (discoveredAttack(line)) tags.push('discoveredAttack');
  if (exposedKing(line)) tags.push('exposedKing');
  if (skewer(line)) tags.push('skewer');
  if (collinearMove(line)) tags.push('collinearMove');
  if (selfInterference(line) || interference(line)) tags.push('interference');
  if (intermezzo(line)) tags.push('intermezzo');
  if (pinPreventsAttack(line) || pinPreventsEscape(line)) tags.push('pin');
  if (attackingF2F7(line)) tags.push('attackingF2F7');
  if (clearance(line)) tags.push('clearance');
  if (enPassant(line)) tags.push('enPassant');
  if (castling(line)) tags.push('castling');
  if (promotion(line)) tags.push('promotion');
  if (underPromotion(line)) tags.push('underPromotion');
  if (capturingDefender(line)) tags.push('capturingDefender');

  if (pieceEndgame(line, 'p')) tags.push('pawnEndgame');
  else if (pieceEndgame(line, 'q')) tags.push('queenEndgame');
  else if (pieceEndgame(line, 'r')) tags.push('rookEndgame');
  else if (pieceEndgame(line, 'b')) tags.push('bishopEndgame');
  else if (pieceEndgame(line, 'n')) tags.push('knightEndgame');
  else if (queenRookEndgame(line)) tags.push('queenRookEndgame');

  if (!tags.includes('backRankMate') && !tags.includes('fork')) {
    if (sideAttack(line, 7, [6, 7], 20)) tags.push('kingsideAttack');
    else if (sideAttack(line, 0, [0, 1, 2], 18)) tags.push('queensideAttack');
  }

  const length = line.nodes.length;
  tags.push(length === 2 ? 'oneMove' : length === 4 ? 'short' : length >= 8 ? 'veryLong' : 'long');
  return tags;
}

/** The individual checks under the names of the original functions, for tests and the coach. */
export const motifChecks: Record<string, (line: Line, type?: PieceType) => unknown> = {
  advanced_pawn: advancedPawn,
  attraction,
  back_rank_mate: backRankMate,
  capturing_defender: capturingDefender,
  check_escape: checkEscape,
  clearance,
  collinear: collinearMove,
  defensive_move: defensiveMove,
  deflection,
  discovered_attack: discoveredAttack,
  fork,
  hanging_piece: hangingPiece,
  interference,
  intermezzo,
  kingside_attack: (line) => sideAttack(line, 7, [6, 7], 20),
  piece_endgame: (line, type) => pieceEndgame(line, type ?? 'p'),
  pin_prevents_attack: pinPreventsAttack,
  pin_prevents_escape: pinPreventsEscape,
  queenside_attack: (line) => sideAttack(line, 0, [0, 1, 2], 18),
  quiet_move: quietMove,
  sacrifice,
  skewer,
  trapped_piece: trappedPiece,
  under_promotion: underPromotion,
  x_ray: xRay,
};
