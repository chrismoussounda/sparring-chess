import type { MoveExplanation } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { motifName } from '../i18n/motifs.js';
import { moveNumber } from './moveNumber.js';

const REPLY_KINDS = new Set<MoveExplanation['kind']>(['mateAllowed', 'loses', 'allows']);

/** `numbered` says whether a Black move gets its "13..." prefix, as the first move of a line does. */
export function lineText(
  line: readonly string[],
  firstPly: number,
  san: (s: string) => string,
  numbered = true,
) {
  return line
    .map((move, i) => {
      const ply = firstPly + i;
      const number =
        ply % 2 === 1 ? `${moveNumber(ply)} ` : i === 0 && numbered ? moveNumber(ply) : '';
      return number + san(move);
    })
    .join(' ');
}

export const ideaName = (t: TFunction, motif: string) =>
  t(`ideas.${motif}`, { defaultValue: motifName(t, motif).toLowerCase() });

/** A run of moves quoted in the text: `moves[from..to)` of a line played from the line's start. */
export interface QuotedLine {
  kind: 'explain' | 'takeBack';
  moves: string[];
  from: number;
  to: number;
  /** Ply of `moves[0]`. */
  firstPly: number;
}

export type ExplanationPart = string | QuotedLine;

const MARK = '\u0001';

/** Where the explanation's line starts: after the move for what it allows, else before it. */
export const lineStartsAfter = (explanation: MoveExplanation) => REPLY_KINDS.has(explanation.kind);

/** The explanation's sentences, with the quoted lines kept apart so they can be played. */
export function explanationParts(
  t: TFunction,
  san: (s: string) => string,
  explanation: MoveExplanation,
  ply: number,
): ExplanationPart[] {
  const { kind, motif, pawns, piece } = explanation;
  const firstPly = lineStartsAfter(explanation) ? ply + 1 : ply;
  const cut = kind.startsWith('mate') && explanation.line.length < pawns * 2 - 1;
  const idea = motif ? ideaName(t, motif) : null;
  const what = piece
    ? t(`explain.piece.${piece.type}`, { square: piece.square })
    : t('explain.material', { count: pawns });
  const text = (() => {
    switch (kind) {
      case 'mateMissed':
      case 'mateAllowed':
        return t(`explain.${kind}`, { count: pawns });
      case 'loses':
        return idea ? t('explain.losesTo', { idea, what }) : t('explain.loses', { what });
      case 'misses':
        return idea ? t('explain.missesWith', { idea, what }) : t('explain.misses', { what });
      case 'allows':
      case 'missesIdea':
        return t(`explain.${kind}`, { idea });
      case 'eval':
        return t('explain.eval', { move: san(explanation.line[0] ?? '') });
    }
  })();
  const { line } = explanation;
  if (line.length === 0) return [t('explain.end', { text })];
  const quoted: QuotedLine[] = [
    { kind: 'explain', moves: line, from: 0, to: line.length, firstPly },
  ];
  let template = t(cut ? 'explain.withCutLine' : 'explain.withLine', {
    text,
    line: `${MARK}0${MARK}`,
  });
  const [take, ...answer] = explanation.takeBack ?? [];
  if (take && answer.length > 0) {
    const moves = [line[0]!, take, ...answer];
    quoted.push(
      { kind: 'takeBack', moves, from: 1, to: 2, firstPly },
      { kind: 'takeBack', moves, from: 2, to: moves.length, firstPly },
    );
    const key = line[0]!.includes('x') ? 'explain.takeBack' : 'explain.take';
    template += ` ${t(key, { take: `${MARK}1${MARK}`, line: `${MARK}2${MARK}` })}`;
  }
  return template
    .split(MARK)
    .map((piece, i) => (i % 2 === 1 ? quoted[Number(piece)]! : piece))
    .filter((piece) => piece !== '');
}

export const quotedText = (quote: QuotedLine, san: (s: string) => string) =>
  lineText(quote.moves.slice(quote.from, quote.to), quote.firstPly + quote.from, san);

/** One sentence saying why the move played at `ply` is bad, with the line that shows it. */
export function explanationText(
  t: TFunction,
  san: (s: string) => string,
  explanation: MoveExplanation,
  ply: number,
) {
  return explanationParts(t, san, explanation, ply)
    .map((part) => (typeof part === 'string' ? part : quotedText(part, san)))
    .join('');
}
