import { parseUci } from '@sparring/shared';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { TFunction } from 'i18next';
import { sanOf } from '../games/review.js';
import { exchangeOn } from './session.js';

export interface PieceAt {
  type: PieceSymbol;
  square: Square;
}

export type MoveIdea =
  | { kind: 'mate' }
  | { kind: 'check'; attacks: PieceAt[] }
  | { kind: 'takes'; piece: PieceAt }
  | { kind: 'threatens'; attacks: PieceAt[] }
  | { kind: 'saves'; piece: PieceAt; moved: boolean };

/** The same position with the other side to move, to see what each side threatens. */
function flipped(chess: Chess): Chess | null {
  const fields = chess.fen().split(' ');
  fields[1] = fields[1] === 'w' ? 'b' : 'w';
  fields[3] = '-';
  try {
    return new Chess(fields.join(' '), { skipValidation: true });
  } catch {
    return null;
  }
}

/** The pieces of the side not to move that the side to move would win by taking them now. */
function winnable(chess: Chess | null): PieceAt[] {
  if (!chess) return [];
  const squares = new Set(
    chess
      .moves({ verbose: true })
      .filter((m) => m.captured && m.captured !== 'k')
      .map((m) => m.to),
  );
  return [...squares].flatMap((square) => {
    const piece = chess.get(square);
    return piece && exchangeOn(chess, square).gain > 0 ? [{ type: piece.type, square }] : [];
  });
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const byValue = (a: PieceAt, b: PieceAt) => VALUE[b.type] - VALUE[a.type];

/** What a move does at a glance: mate, check, a capture, a new threat, or a piece taken out of danger. */
export function moveIdea(fen: string, uci: string): MoveIdea | null {
  const chess = new Chess(fen);
  const theirsBefore = winnable(flipped(chess));
  const oursBefore = new Set(winnable(chess).map((p) => p.square));
  const move = chess.move(parseUci(uci));
  if (chess.isCheckmate()) return { kind: 'mate' };

  const attacks = winnable(flipped(chess))
    .filter((p) => !oursBefore.has(p.square))
    .sort(byValue)
    .slice(0, 2);
  if (chess.inCheck()) return { kind: 'check', attacks };
  if (move.captured) return { kind: 'takes', piece: { type: move.captured, square: move.to } };
  if (attacks.length > 0) return { kind: 'threatens', attacks };

  const theirsAfter = new Set(winnable(chess).map((p) => p.square));
  const saved = theirsBefore
    .sort(byValue)
    .find((p) => !theirsAfter.has(p.square === move.from ? move.to : p.square));
  return saved ? { kind: 'saves', piece: saved, moved: saved.square === move.from } : null;
}

/**
 * One sentence saying what `uci` does in `fen`, or null when it does none of these. `own` is
 * false for the opponent's moves, whose threats came from the player.
 */
export function moveIdeaText(
  t: TFunction,
  san: (s: string) => string,
  fen: string,
  uci: string,
  own = true,
): string | null {
  const idea = moveIdea(fen, uci);
  if (!idea) return null;
  const move = san(sanOf(fen, uci));
  const name = (p: PieceAt) => t(`explain.piece.${p.type}`, { square: p.square });
  const list = (pieces: PieceAt[]) =>
    pieces.length > 1
      ? t('puzzles.does.and', { a: name(pieces[0]!), b: name(pieces[1]!) })
      : name(pieces[0]!);
  switch (idea.kind) {
    case 'mate':
      return t('puzzles.does.mate', { move });
    case 'check':
      return idea.attacks.length > 0
        ? t('puzzles.does.checkAttacks', { move, pieces: list(idea.attacks) })
        : t('puzzles.does.check', { move });
    case 'takes':
      return t('puzzles.does.takes', { move, piece: name(idea.piece) });
    case 'threatens':
      return t('puzzles.does.threatens', { move, pieces: list(idea.attacks) });
    case 'saves':
      return t(
        idea.moved
          ? 'puzzles.does.savesMoved'
          : own
            ? 'puzzles.does.protects'
            : 'puzzles.does.protectsTheirs',
        {
          move,
          piece: name(idea.piece),
        },
      );
  }
}
