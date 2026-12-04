import type { Language, Side } from '@sparring/shared';
import type { PieceSymbol } from 'chess.js';
import type { TFunction } from 'i18next';
import { usePrefs } from '../prefs.js';
import type { Whose } from './parse.js';
import { recognitionCtor } from './recognition.js';

export const BLINDFOLDS = ['off', 'pieces', 'board'] as const;
export type Blindfold = (typeof BLINDFOLDS)[number];

const ORDER: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

/** The squares of one side's pieces of a kind, file by file (a1, a2… h8). */
export function squaresOf(fen: string, piece: PieceSymbol, side: Side): string[] {
  const letter = side === 'white' ? piece.toUpperCase() : piece;
  const squares: string[] = [];
  fen
    .split(' ')[0]!
    .split('/')
    .forEach((row, i) => {
      let file = 0;
      for (const char of row) {
        if (/\d/.test(char)) file += Number(char);
        else {
          if (char === letter) squares.push(`${'abcdefgh'[file]}${8 - i}`);
          file += 1;
        }
      }
    });
  return squares.sort();
}

const other = (side: Side): Side => (side === 'white' ? 'black' : 'white');

const list = (items: string[], lang: Language) =>
  new Intl.ListFormat(lang, { type: 'conjunction' }).format(items);

function sideAnswer(
  t: TFunction,
  lang: Language,
  fen: string,
  piece: PieceSymbol,
  whose: Exclude<Whose, 'any'>,
  player: Side,
) {
  const side = whose === 'mine' ? player : whose === 'theirs' ? other(player) : whose;
  const squares = squaresOf(fen, piece, side);
  const count = squares.length;
  const name = t(`voice.blind.pieces.${piece}`, { count });
  if (!count) return t(`voice.blind.${whose}None`, { piece: name });
  return t(`voice.blind.${whose}`, {
    count,
    context: t(`voice.blind.gender.${piece}`),
    piece: name,
    squares: list(squares, lang),
  });
}

/** The answer to "where is my queen?" for the player's side. */
export function whereAnswer(
  t: TFunction,
  lang: Language,
  fen: string,
  piece: PieceSymbol,
  whose: Whose,
  player: Side,
): string {
  if (whose !== 'any') return sideAnswer(t, lang, fen, piece, whose, player);
  const none = !squaresOf(fen, piece, 'white').length && !squaresOf(fen, piece, 'black').length;
  if (none)
    return t('voice.blind.noneAtAll', { piece: t(`voice.blind.pieces.${piece}`, { count: 0 }) });
  return [
    sideAnswer(t, lang, fen, piece, 'mine', player),
    sideAnswer(t, lang, fen, piece, 'theirs', player),
  ].join(' ');
}

/** Every piece on the board, White then Black, and whose move it is. */
export function positionAnswer(t: TFunction, lang: Language, fen: string): string {
  const side = (color: Side) =>
    t(`voice.blind.${color}`, {
      pieces: ORDER.map((piece) => ({ piece, squares: squaresOf(fen, piece, color) }))
        .filter(({ squares }) => squares.length)
        .map(({ piece, squares }) =>
          t('voice.blind.item', {
            piece: t(`voice.blind.pieces.${piece}`, { count: squares.length }),
            squares: list(squares, lang),
          }),
        )
        .join(t('voice.blind.separator')),
    });
  const turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  return [side('white'), side('black'), t(`voice.blind.${turn}ToMove`)].join(' ');
}

/** Covering the board needs the microphone: without it, only the pieces are hidden. */
export function effectiveBlindfold(blindfold: Blindfold, mic: boolean): Blindfold {
  return blindfold === 'board' && !(mic && recognitionCtor()) ? 'pieces' : blindfold;
}

export function useBlindfold(): Blindfold {
  const prefs = usePrefs();
  return effectiveBlindfold(prefs.blindfold, prefs.mic);
}
