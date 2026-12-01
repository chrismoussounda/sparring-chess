import { englishSan, type Language } from '@sparring/shared';
import { bareSan, extractMoves } from './san.js';

export interface Validation {
  ok: boolean;
  /** Moves in the text that are not in the provided lines. */
  invented: string[];
}

/** Every move the text writes must be one of the moves the coach was given. */
export function validateMoves(
  text: string,
  allowed: readonly string[],
  lang: Language,
): Validation {
  const known = new Set(allowed.map(bareSan));
  const invented = extractMoves(text, lang).filter(
    (move) => !known.has(bareSan(englishSan(move, lang))),
  );
  return { ok: invented.length === 0, invented: [...new Set(invented)] };
}

/** Drops the sentences that write an invented move. */
export function stripInventedMoves(text: string, invented: readonly string[]): string {
  if (invented.length === 0) return text;
  // A period after a bare number is a move number ("12. Nf3"), not the end of a sentence.
  return text
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?])(?<!(?:^|\s)\d+\.)\s+/)
        .filter((sentence) => !invented.some((move) => sentence.includes(move)))
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n');
}
