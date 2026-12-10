import type { GuideKind, GuideQuestion } from '@sparring/shared';
import { Chess } from 'chess.js';
import { isDefended, isInBadSpot, pieceValue } from './attacks.js';
import { blunderRisk } from './blunder.js';
import { Board, opposite, parseSquare, squareName } from './board.js';
import { positionFacts } from './facts.js';
import { passTurn } from './thinking.js';

/** Pieces of `color` (not the king or pawns) that the other side attacks. */
function attacked(board: Board, color: 'w' | 'b'): string[] {
  return board
    .pieceMap()
    .filter(([, p]) => p.color === color && p.type !== 'k' && p.type !== 'p')
    .filter(([s]) => board.attackers(opposite(color), s).length > 0)
    .map(([s]) => squareName(s));
}

/** Undefended enemy pieces the side to move can take without losing material back. */
function freeTargets(fen: string): { free: string[]; undefended: boolean } {
  const board = Board.fromFen(fen);
  const free = new Set<string>();
  let undefended = false;
  for (const move of new Chess(fen).moves({ verbose: true })) {
    if (!move.captured || move.captured === 'k') continue;
    const square = board.pieceMap().find(([s]) => squareName(s) === move.to);
    if (!square || isDefended(board, square[1], square[0])) continue;
    undefended = true;
    if (pieceValue(move.captured) > 0 && !blunderRisk(fen, move.lan)) free.add(move.to);
  }
  return { free: [...free], undefended };
}

function mateInOne(fen: string): boolean {
  const chess = new Chess(fen);
  return chess.moves({ verbose: true }).some((move) => {
    chess.move(move);
    const mate = chess.isCheckmate();
    chess.undo();
    return mate;
  });
}

/** The opponent's moves that would win material or mate, if it were their turn. */
function opponentThreats(fen: string): string[] | null {
  const flipped = passTurn(fen);
  return flipped ? winningMoves(flipped) : null;
}

/** The moves of the side to play that win material or mate. */
export function winningMoves(fen: string): string[] {
  const board = Board.fromFen(fen);
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    const mate = chess.isCheckmate();
    chess.undo();
    const wins =
      move.captured &&
      move.captured !== 'k' &&
      isInBadSpot(board, parseSquare(move.to)) &&
      !blunderRisk(fen, move.lan);
    if (mate || wins) out.push(move.san);
  }
  return out;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Every question the position answers clearly, the real ones first: a question whose answer is
 * "nothing" or "safe" is a control, asked now and then so the player does not learn to guess.
 */
export function guideQuestions(
  fen: string,
  random: () => number = Math.random,
): { real: GuideQuestion[]; control: GuideQuestion[] } {
  const board = Board.fromFen(fen);
  const facts = positionFacts(fen);
  const me = facts.turn;
  const real: GuideQuestion[] = [];
  const control: GuideQuestion[] = [];

  const mine = attacked(board, me);
  if (!facts.inCheck) {
    if (mine.length > 0 && mine.length <= 3) real.push({ kind: 'attacked', answer: mine });
    else if (mine.length === 0) control.push({ kind: 'attacked', answer: [] });
  }

  const { free, undefended } = freeTargets(fen);
  if (free.length > 0 && free.length <= 2) real.push({ kind: 'free', answer: free });
  else if (!undefended) control.push({ kind: 'free', answer: [] });

  const king = facts.kings[me];
  const flipped = passTurn(fen);
  const theirMate = flipped ? mateInOne(flipped) : false;
  if (facts.inCheck || theirMate || king.attackers.length >= 2) {
    real.push({ kind: 'king', answer: { safe: false } });
  } else if (
    king.attackers.length === 0 &&
    king.pawnShield >= 2 &&
    flipped &&
    positionFacts(flipped).checks.length === 0
  ) {
    control.push({ kind: 'king', answer: { safe: true } });
  }

  const threats = facts.inCheck ? null : opponentThreats(fen);
  if (threats && threats.length > 0 && threats.length <= 2 && flipped) {
    const quiet = shuffle(
      new Chess(flipped).moves().filter((san) => !threats.includes(san) && !/[x+#]/.test(san)),
      random,
    ).slice(0, 4 - threats.length);
    if (quiet.length >= 2) {
      real.push({
        kind: 'threat',
        answer: threats,
        choices: shuffle([...threats, ...quiet], random),
      });
    }
  }
  return { real, control };
}

/** One question to ask, or null; kinds in `skip` are left out (the player has them down). */
export function pickGuideQuestion(
  fen: string,
  skip: readonly GuideKind[] = [],
  random: () => number = Math.random,
): GuideQuestion | null {
  const { real, control } = guideQuestions(fen, random);
  const keep = (q: GuideQuestion) => !skip.includes(q.kind);
  const pool = random() < 0.25 ? control.filter(keep) : real.filter(keep);
  return pool.length > 0 ? pool[Math.floor(random() * pool.length)]! : null;
}
