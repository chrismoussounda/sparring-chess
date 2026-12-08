import type { GuideQuestion } from '@sparring/shared';
import { passTurn } from '@sparring/tactics';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import { arrow, circle } from '../components/board/shapes.js';
import type { GuideAsk } from './engineGame.js';

export type GuideReply =
  | { kind: 'squares'; squares: string[] }
  | { kind: 'king'; safe: boolean }
  | { kind: 'threat'; san: string };

export const pointsAtSquares = (question: GuideQuestion) =>
  question.kind === 'attacked' || question.kind === 'free';

export function isRight(question: GuideQuestion, reply: GuideReply): boolean {
  switch (question.kind) {
    case 'attacked':
    case 'free': {
      if (reply.kind !== 'squares') return false;
      const picked = new Set(reply.squares);
      return picked.size === question.answer.length && question.answer.every((s) => picked.has(s));
    }
    case 'king':
      return reply.kind === 'king' && reply.safe === question.answer.safe;
    case 'threat':
      return reply.kind === 'threat' && question.answer.includes(reply.san);
  }
}

/** The opponent's move in SAN as UCI, from the position where the player is to move. */
export function threatUci(fen: string, san: string): string | null {
  const flipped = passTurn(fen);
  if (!flipped) return null;
  try {
    const move = new Chess(flipped).move(san);
    return move.from + move.to;
  } catch {
    return null;
  }
}

function kingSquare(fen: string): string | null {
  const chess = new Chess(fen);
  const turn = chess.turn();
  for (const row of chess.board())
    for (const piece of row) if (piece?.type === 'k' && piece.color === turn) return piece.square;
  return null;
}

/** The player's picks while they answer; the answer once they have. */
export function guideShapes(fen: string, guide: GuideAsk, picks: readonly string[]): DrawShape[] {
  const { question } = guide;
  if (guide.answered === null)
    return pointsAtSquares(question) ? picks.map((s) => circle(s, 'blue')) : [];
  switch (question.kind) {
    case 'attacked':
    case 'free':
      return [
        ...question.answer.map((s) => circle(s, 'green')),
        ...picks.filter((s) => !question.answer.includes(s)).map((s) => circle(s, 'red')),
      ];
    case 'king': {
      const king = kingSquare(fen);
      return king ? [circle(king, question.answer.safe ? 'green' : 'red')] : [];
    }
    case 'threat':
      return question.answer.flatMap((san) => {
        const uci = threatUci(fen, san);
        return uci ? [arrow(uci, 'red')] : [];
      });
  }
}
