import { type Language, localSan } from '@sparring/shared';
import { formatScore } from './prompts.js';
import type { MoveReport } from './report.js';
import { numberedLine } from './san.js';
import { pieceWords, templateComment } from './templates.js';

const GRADES = {
  en: {
    inaccuracy: 'an inaccuracy',
    mistake: 'a mistake',
    blunder: 'a blunder',
    'missed-win': 'a missed win',
  },
  fr: {
    inaccuracy: 'une imprécision',
    mistake: 'une erreur',
    blunder: 'une gaffe',
    'missed-win': 'un gain manqué',
  },
} as const;

/** A comment from the facts alone, used when the LLM is off, over budget or failing. */
export function factsComment(report: MoveReport, lang: Language): string {
  const template = templateComment(report, lang);
  if (template) return template;
  const played = localSan(report.played.san, lang);
  const line = numberedLine(report.fen, report.bestLine.slice(0, 3), lang);
  const cls = report.classification.class;
  if (cls in GRADES[lang]) {
    const grade = GRADES[lang][cls as keyof (typeof GRADES)['en']];
    return lang === 'en'
      ? `${played} is ${grade}. Better was ${line} (${formatScore(report.scoreBefore, lang)}).`
      : `${played} est ${grade}. Il fallait jouer ${line} (${formatScore(report.scoreBefore, lang)}).`;
  }
  return lang === 'en' ? `${played} is a good move.` : `${played} est un bon coup.`;
}

/** What the opponent's move does, from the facts alone. */
export function opponentComment(report: MoveReport, lang: Language): string {
  const san = localSan(report.played.san, lang);
  if (report.played.mate) return lang === 'en' ? `${san} is checkmate.` : `${san} est mat.`;
  const target =
    report.played.createdTargets[0] ?? report.played.attacks.find((p) => p.piece !== 'p');
  if (report.played.check) {
    return lang === 'en' ? `${san} gives check.` : `${san} fait échec.`;
  }
  if (target) {
    const piece = pieceWords(target.piece, lang).your;
    return lang === 'en'
      ? `${san} attacks ${piece} on ${target.square}.`
      : `${san} attaque ${piece} en ${target.square}.`;
  }
  return lang === 'en'
    ? `${san} makes no direct threat. Ask yourself what it prepares.`
    : `${san} ne menace rien directement. Demande-toi ce qu’il prépare.`;
}
