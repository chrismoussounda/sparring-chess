import type { Language } from '@sparring/shared';
import { Chess } from 'chess.js';

const FRENCH_PIECES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
const ENGLISH_PIECES = Object.fromEntries(
  Object.entries(FRENCH_PIECES).map(([en, fr]) => [fr, en]),
);

/** SAN in the player's language: French uses R, D, T, F and C for the pieces. */
export function localSan(san: string, lang: Language): string {
  if (lang === 'en') return san;
  return san.replace(/[KQRBN]/g, (letter) => FRENCH_PIECES[letter]!);
}

export function englishSan(san: string, lang: Language): string {
  if (lang === 'en') return san;
  return san.replace(/[RDTFC](?=[a-h1-8x])|(?<==)[DTFC]/g, (letter) => ENGLISH_PIECES[letter]!);
}

/** SAN moves of a line of UCI moves played from `fen`; stops at the first illegal move. */
export function lineToSan(fen: string, uciMoves: readonly string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of uciMoves) {
    try {
      sans.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return sans;
}

/** "12. Nf3 Nc6 13. Bb5" with move numbers taken from the FEN. */
export function numberedLine(fen: string, sans: readonly string[], lang: Language): string {
  const [, turn = 'w', , , , fullmove = '1'] = fen.split(' ');
  let number = Number(fullmove);
  let white = turn === 'w';
  const parts: string[] = [];
  sans.forEach((san, i) => {
    if (white) parts.push(`${number}. ${localSan(san, lang)}`);
    else parts.push(i === 0 ? `${number}... ${localSan(san, lang)}` : localSan(san, lang));
    if (!white) number++;
    white = !white;
  });
  return parts.join(' ');
}

const PIECE_LETTERS = { en: 'KQRBN', fr: 'RDTFC' } as const;

/**
 * Moves written in a text that cannot be anything but a move: piece moves, captures,
 * castling, promotions and checks. A bare square like "e4" is not counted, since the
 * coach also names squares.
 */
export function extractMoves(text: string, lang: Language): string[] {
  const p = PIECE_LETTERS[lang];
  const pattern = new RegExp(
    String.raw`(?<![\w-])(?:O-O(?:-O)?[+#]?|[${p}][a-h]?[1-8]?x?[a-h][1-8][+#]?|[a-h]x[a-h][1-8](?:=[${p.slice(1)}])?[+#]?|[a-h][1-8]=[${p.slice(1)}][+#]?|[a-h][1-8][+#])(?![\w-])`,
    'g',
  );
  return [...text.matchAll(pattern)].map((m) => m[0]);
}

export const bareSan = (san: string) => san.replace(/[+#!?]/g, '');
