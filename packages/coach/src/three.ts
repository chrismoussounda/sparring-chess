import type { CoachTone, Language } from '@sparring/shared';
import { systemPrompt, type PromptOptions } from './prompts.js';
import {
  factsLesson,
  momentOf,
  summaryMoves,
  summaryPrompt,
  type SummaryGame,
  type SummaryMistake,
} from './summary.js';

export const THREE_THINGS = 3;

export interface ThreeSentence {
  ply: number;
  text: string;
}

/** The player's costliest mistakes, costliest first. */
export function threeMistakes(game: SummaryGame): SummaryMistake[] {
  return [...game.mistakes].sort((a, b) => b.drop - a.drop).slice(0, THREE_THINGS);
}

const TEXT = {
  en: {
    rules: (n: number) => [
      `For the three things to remember from a game, write exactly ${n} lines: one per key moment, in the order the moments are listed.`,
      'Each line is at most 25 words, in 1 or 2 short sentences and plain words a beginner understands: name the move, say what it gave away (name the piece, if one was lost) and one idea to reuse.',
      'Give only the better move, never the whole line after it.',
      "When a moment gives the player's reason, say in a few words whether that idea held, in place of the idea to reuse, so the line stays within 25 words.",
      'No numbering, no bullets, no blank lines, no introduction and no conclusion.',
    ],
    task: (n: number) => `Write the ${n} lines, one per key moment, in the same order.`,
  },
  fr: {
    rules: (n: number) => [
      `Pour les trois choses à retenir d’une partie, écris exactement ${n} lignes : une par moment clé, dans l’ordre où les moments sont listés.`,
      'Chaque ligne fait au plus 25 mots, en 1 ou 2 phrases courtes et en mots simples qu’un débutant comprend : cite le coup, dis ce qu’il a donné (nomme la pièce, s’il en a perdu une) et une idée à réutiliser.',
      'Donne seulement le meilleur coup, jamais toute la suite.',
      'Quand un moment donne la raison du joueur, dis en quelques mots si son idée tenait, à la place de l’idée à réutiliser, pour rester en 25 mots au plus.',
      'Pas de numéros, pas de puces, pas de lignes vides, pas d’introduction ni de conclusion.',
    ],
    task: (n: number) => `Écris les ${n} lignes, une par moment clé, dans le même ordre.`,
  },
} as const;

export function threeSystemPrompt(lang: Language, tone: CoachTone, count: number): string {
  return [systemPrompt(lang, tone), ...TEXT[lang].rules(count).map((rule) => `- ${rule}`)].join(
    '\n',
  );
}

/** The game's facts with only the three moments, listed in the order they were played. */
export function threePrompt(game: SummaryGame, options: PromptOptions): string {
  const mistakes = threeMistakes(game);
  const lines = summaryPrompt({ ...game, mistakes }, options).split('\n');
  lines[lines.length - 1] = TEXT[options.lang].task(mistakes.length);
  return lines.join('\n');
}

export function threeMoves(game: SummaryGame): string[] {
  return summaryMoves({ ...game, mistakes: threeMistakes(game) });
}

/**
 * The model's lines matched to the moments (listed by ply in the prompt), costliest first; null
 * unless there is exactly one line per moment.
 */
export function parseThree(text: string, game: SummaryGame): ThreeSentence[] | null {
  const mistakes = threeMistakes(game);
  const bare = text
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean);
  // A line may open with a move like "1. f3", so only a 1, 2, 3 sequence is numbering.
  const numbered =
    bare.length > 1 && bare.every((line, i) => new RegExp(`^${i + 1}[.)]\\s`).test(line));
  const lines = numbered ? bare.map((line) => line.replace(/^\d[.)]\s+/, '')) : bare;
  if (lines.length !== mistakes.length) return null;
  const byPly = [...mistakes].sort((a, b) => a.ply - b.ply);
  const said = new Map(byPly.map((m, i) => [m.ply, lines[i]!]));
  return mistakes.map((m) => ({ ply: m.ply, text: said.get(m.ply)! }));
}

export function threeFacts(game: SummaryGame, lang: Language): ThreeSentence[] {
  return threeMistakes(game).map((m) => ({
    ply: m.ply,
    text: factsLesson(momentOf(m, lang), lang),
  }));
}
