import { englishSan, type Language, type PlayedMove } from '@sparring/shared';
import { Chess } from 'chess.js';
import { sanLine } from './explore.js';

export type TextPart = string | { label: string; move: PlayedMove };

const LETTERS: Record<Language, string> = { en: 'KQRBN', fr: 'RDTFC' };

const token = (lang: Language) =>
  new RegExp(
    `(?<![\\p{L}\\d])(\\d+\\s*(?:\\.{1,3}|…)\\s*)?((?:O-O-O|O-O|[${LETTERS[lang]}][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[${LETTERS[lang]}])?|[a-h][1-8](?:=[${LETTERS[lang]}])?)[+#]?)(?![\\p{L}\\d])`,
    'gu',
  );

// "The e4 square", "a knight on e4": a place on the board, not a move.
const BEFORE_SQUARE =
  /(?:\b(?:on|to|from|square|squares|at|of|via|sur|en|case|cases|de|vers|pawn|pion|à|the|la)\s+)$/iu;
const AFTER_SQUARE = /^\s*(?:square|pawn)\b/i;

/**
 * Splits a text into plain words and the moves it quotes, each with the position it leads to.
 * A move is tried after the one quoted just before it, then from each of `fens` in order; one that
 * is legal nowhere stays plain text.
 */
export function quotedMoves(text: string, fens: readonly string[], lang: Language): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  let line: string | null = null;
  for (const match of text.matchAll(token(lang))) {
    const [whole, number, written] = match;
    const before = text.slice(0, match.index);
    const between = text.slice(end, match.index);
    const follows = line !== null && !/\p{L}/u.test(between);
    const square = /^[a-h][1-8]$/.test(written!);
    if (
      square &&
      !number &&
      !follows &&
      (BEFORE_SQUARE.test(before) || AFTER_SQUARE.test(text.slice(match.index + whole.length)))
    )
      continue;
    const starts = follows ? [line!, ...fens] : line === null ? fens : [...fens, line];
    const move = playFirst(starts, englishSan(written!, lang), number);
    if (!move) continue;
    if (between) parts.push(between);
    parts.push({ label: whole, move });
    end = match.index + whole.length;
    line = move.fenAfter;
  }
  if (end < text.length) parts.push(text.slice(end));
  return parts;
}

function playFirst(fens: readonly string[], san: string, number?: string): PlayedMove | null {
  for (const fen of fens) {
    if (number && !numberFits(fen, number)) continue;
    const [move] = sanLine(fen, [san]);
    if (move) return move;
  }
  return null;
}

/** Whether a "12." or "12..." is the move to play in `fen`. */
function numberFits(fen: string, number: string): boolean {
  const chess = new Chess(fen);
  if (Number.parseInt(number, 10) !== chess.moveNumber()) return false;
  return /(?:\.{2,3}|…)\s*$/.test(number) === (chess.turn() === 'b');
}
