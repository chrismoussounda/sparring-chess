import type { MoveExplanation } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { motifName } from '../i18n/motifs.js';
import { moveNumber } from './review.js';

const REPLY_KINDS = new Set<MoveExplanation['kind']>(['mateAllowed', 'loses', 'allows']);

export function lineText(line: readonly string[], firstPly: number, san: (s: string) => string) {
  return line
    .map((move, i) => {
      const ply = firstPly + i;
      const number = ply % 2 === 1 ? `${moveNumber(ply)} ` : i === 0 ? moveNumber(ply) : '';
      return number + san(move);
    })
    .join(' ');
}

export const ideaName = (t: TFunction, motif: string) =>
  t(`ideas.${motif}`, { defaultValue: motifName(t, motif).toLowerCase() });

/** One sentence saying why the move played at `ply` is bad, with the line that shows it. */
export function explanationText(
  t: TFunction,
  san: (s: string) => string,
  explanation: MoveExplanation,
  ply: number,
) {
  const { kind, motif, pawns, piece } = explanation;
  const firstPly = REPLY_KINDS.has(kind) ? ply + 1 : ply;
  const line = lineText(explanation.line, firstPly, san);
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
  if (!line) return t('explain.end', { text });
  const sentence = t(cut ? 'explain.withCutLine' : 'explain.withLine', { text, line });
  const [take, ...answer] = explanation.takeBack ?? [];
  if (!take || answer.length === 0) return sentence;
  const failure = t('explain.takeBack', {
    take: lineText([take], firstPly + 1, san),
    line: lineText(answer, firstPly + 2, san),
  });
  return `${sentence} ${failure}`;
}
