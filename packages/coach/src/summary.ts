import {
  type CoachTone,
  type Language,
  type MoveClass,
  type Phase,
  type Side,
} from '@sparring/shared';
import { blunderRisk, ENDGAME_MOTIFS, PLAIN_MOTIFS, type Motif } from '@sparring/tactics';
import { systemPrompt, type PromptOptions } from './prompts.js';
import { lineToSan, numberedLine } from './san.js';
import { pieceWords } from './templates.js';
import { motifTerms } from './terms.js';

export const SUMMARY_LESSONS = 3;
const KEY_MOMENTS = 5;
const BEST_LINE_PLIES = 5;

export interface SummaryMistake {
  ply: number;
  fen: string;
  played: string;
  /** UCI, like `played`. */
  bestLine: readonly string[];
  classification: MoveClass;
  /** Win-% points lost by the move. */
  drop: number;
  phase: Phase;
  timeTrouble: boolean;
  missedMotifs: readonly string[];
  allowedMotifs: readonly string[];
  /** What the player said they meant before the move. */
  reason?: string;
}

export interface SummaryGame {
  myColor: Side;
  result: '1-0' | '0-1' | '1/2-1/2';
  opening: string | null;
  accuracy: { player: number | null; opponent: number | null };
  mistakes: readonly SummaryMistake[];
}

export interface Moment {
  move: string;
  bestMove: string;
  best: string;
  bestSans: string[];
  mistake: SummaryMistake;
}

/** The player's costliest mistakes, in the order they were played. */
function keyMoments(game: SummaryGame, lang: Language): Moment[] {
  return [...game.mistakes]
    .sort((a, b) => b.drop - a.drop)
    .slice(0, KEY_MOMENTS)
    .sort((a, b) => a.ply - b.ply)
    .map((mistake) => momentOf(mistake, lang));
}

export function momentOf(mistake: SummaryMistake, lang: Language): Moment {
  const bestSans = lineToSan(mistake.fen, mistake.bestLine.slice(0, BEST_LINE_PLIES));
  return {
    move: numberedLine(mistake.fen, lineToSan(mistake.fen, [mistake.played]), lang),
    bestMove: numberedLine(mistake.fen, bestSans.slice(0, 1), lang),
    best: numberedLine(mistake.fen, bestSans, lang),
    bestSans,
    mistake,
  };
}

/** Moves the summary may name: those played at the key moments and their best lines. */
export function summaryMoves(game: SummaryGame): string[] {
  return keyMoments(game, 'en').flatMap((m) => [
    ...lineToSan(m.mistake.fen, [m.mistake.played]),
    ...m.bestSans,
  ]);
}

const outcome = (game: SummaryGame): 'won' | 'lost' | 'drew' => {
  if (game.result === '1/2-1/2') return 'drew';
  return (game.result === '1-0') === (game.myColor === 'white') ? 'won' : 'lost';
};

const terms = (motifs: readonly string[], lang: Language) => motifTerms(motifs as Motif[], lang);

const TEXT = {
  en: {
    rules: [
      'For a game summary, write exactly 3 lessons, one per line, each in 1 or 2 short sentences.',
      'Each lesson names the moment it comes from and gives an idea the player can reuse.',
      'No numbering, no bullets, no blank lines.',
      'No introduction and no conclusion: only the 3 lessons.',
      "When a moment gives the player's reason, say in a few words whether that idea held.",
    ],
    sep: ': ',
    semi: '; ',
    percent: (n: number) => `${n}%`,
    color: { white: 'White', black: 'Black' },
    outcome: { won: 'the player won', lost: 'the player lost', drew: 'draw' },
    playerColor: 'Player color',
    result: 'Result',
    opening: 'Opening',
    accuracy: (player: string, opponent: string) =>
      `Accuracy: player ${player}, opponent ${opponent}`,
    moments: "Key moments (the player's biggest mistakes, in order)",
    none: 'none: the player made no mistake or blunder',
    moment: (m: Moment, grade: string, phase: string) =>
      `- ${m.move} (${grade}, ${phase}, winning chances lost: ${Math.round(m.mistake.drop)}%). Better: ${m.best}`,
    missed: 'missed',
    allowed: 'allowed',
    hanging: (piece: string, square: string) => `left hanging: ${piece} on ${square}`,
    timeTrouble: 'in time trouble',
    reason: (text: string) => `player's reason: “${text}”`,
    grades: { mistake: 'mistake', blunder: 'blunder', 'missed-win': 'missed win' },
    phases: { opening: 'opening', middlegame: 'middlegame', endgame: 'endgame' },
    task: 'Write the 3 most useful lessons from this game for the player.',
    unknown: '?',
  },
  fr: {
    rules: [
      'Pour un résumé de partie, écris exactement 3 leçons, une par ligne, chacune en 1 ou 2 phrases courtes.',
      "Chaque leçon cite le moment d'où elle vient et donne une idée réutilisable.",
      'Pas de numéros, pas de puces, pas de lignes vides.',
      'Pas d’introduction ni de conclusion : seulement les 3 leçons.',
      'Quand un moment donne la raison du joueur, dis en quelques mots si son idée tenait.',
    ],
    sep: ' : ',
    semi: ' ; ',
    percent: (n: number) => `${n} %`,
    color: { white: 'les Blancs', black: 'les Noirs' },
    outcome: { won: 'le joueur a gagné', lost: 'le joueur a perdu', drew: 'nulle' },
    playerColor: 'Couleur du joueur',
    result: 'Résultat',
    opening: 'Ouverture',
    accuracy: (player: string, opponent: string) =>
      `Précision : joueur ${player}, adversaire ${opponent}`,
    moments: 'Moments clés (les plus grosses erreurs du joueur, dans l’ordre)',
    none: 'aucun : le joueur n’a fait ni erreur ni gaffe',
    moment: (m: Moment, grade: string, phase: string) =>
      `- ${m.move} (${grade}, ${phase}, chances de gain perdues : ${Math.round(m.mistake.drop)} %). Mieux : ${m.best}`,
    missed: 'manqué',
    allowed: 'permis',
    hanging: (piece: string, square: string) => `laissé en prise : ${piece} en ${square}`,
    timeTrouble: 'en zeitnot',
    reason: (text: string) => `raison du joueur : « ${text} »`,
    grades: { mistake: 'erreur', blunder: 'gaffe', 'missed-win': 'gain manqué' },
    phases: { opening: 'ouverture', middlegame: 'milieu de partie', endgame: 'finale' },
    task: 'Écris les 3 leçons les plus utiles de cette partie pour le joueur.',
    unknown: '?',
  },
} as const;

/** The mover's most valuable piece the move leaves to be taken, so the coach can name it. */
function hangingPieces(mistake: SummaryMistake, lang: Language): string[] {
  const piece = blunderRisk(mistake.fen, mistake.played)?.hanging[0];
  return piece ? [TEXT[lang].hanging(pieceWords(piece.piece, lang).the, piece.square)] : [];
}

const grade = (cls: MoveClass, lang: Language) =>
  (TEXT[lang].grades as Partial<Record<MoveClass, string>>)[cls] ?? cls;

export function summarySystemPrompt(lang: Language, tone: CoachTone): string {
  return [systemPrompt(lang, tone), ...TEXT[lang].rules.map((rule) => `- ${rule}`)].join('\n');
}

/** The facts of a finished game, as the user message of a game summary. */
export function summaryPrompt(game: SummaryGame, options: PromptOptions): string {
  const { lang } = options;
  const t = TEXT[lang];
  const pct = (n: number | null) => (n === null ? t.unknown : t.percent(Math.round(n)));
  const moments = keyMoments(game, lang);
  const lines = [
    `${t.playerColor}${t.sep}${t.color[game.myColor]}`,
    `${t.result}${t.sep}${game.result} (${t.outcome[outcome(game)]})`,
    ...(game.opening ? [`${t.opening}${t.sep}${game.opening}`] : []),
    t.accuracy(pct(game.accuracy.player), pct(game.accuracy.opponent)),
    `${t.moments}${moments.length === 0 ? `${t.sep}${t.none}` : t.sep.trimEnd()}`,
  ];
  for (const m of moments) {
    const details = [
      ...terms(m.mistake.missedMotifs, lang).map((term) => `${t.missed}${t.sep}${term}`),
      ...terms(m.mistake.allowedMotifs, lang).map((term) => `${t.allowed}${t.sep}${term}`),
      ...hangingPieces(m.mistake, lang),
      ...(m.mistake.timeTrouble ? [t.timeTrouble] : []),
      // One line per moment: the player's text must not break the list.
      ...(m.mistake.reason ? [t.reason(m.mistake.reason.replace(/\s+/g, ' ').trim())] : []),
    ];
    lines.push(
      t.moment(m, grade(m.mistake.classification, lang), t.phases[m.mistake.phase]) +
        (details.length > 0 ? `${t.semi}${details.join(', ')}` : ''),
    );
  }
  lines.push('', t.task);
  return lines.join('\n');
}

/** The model's lessons, without the numbering or bullets it may add anyway. */
export function parseLessons(text: string): string[] {
  const lines = text
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean);
  // A lesson may open with a move like "12. Nf3", so only a 1, 2, 3 sequence is numbering.
  const numbered =
    lines.length > 1 && lines.every((line, i) => new RegExp(`^${i + 1}[.)]\\s`).test(line));
  const lessons = lines.map((line) => (numbered ? line.replace(/^\d+[.)]\s+/, '') : line));
  // Each lesson names its moment: extra lines without a move are an introduction or a conclusion.
  const cites = lessons.some((line) => MOVE.test(line));
  let start = 0;
  let end = lessons.length;
  while (cites && end - start > SUMMARY_LESSONS && !MOVE.test(lessons[start]!)) start++;
  while (cites && end - start > SUMMARY_LESSONS && !MOVE.test(lessons[end - 1]!)) end--;
  return lessons.slice(start, start + SUMMARY_LESSONS);
}

const MOVE = /\b\d+\.(?:\.\.)?\s?[KQRBNDTFCO]?[a-h]?[1-8]?x?[a-h][1-8]|\bO-O/;

const FACTS = {
  en: {
    clean: 'No mistake or blunder in this game: keep checking every move like this.',
    graded: { mistake: 'a mistake', blunder: 'a blunder', 'missed-win': 'a missed win' },
    lesson: (m: Moment, graded: string) => `${m.move} was ${graded}: ${m.bestMove} was better.`,
    missed: (term: string) => ` Idea to spot: ${term}.`,
    allowed: (term: string) => ` Your move allowed this: ${term}.`,
    clock: ' Your clock was low: save time in the opening for moments like this.',
  },
  fr: {
    clean: 'Aucune erreur ni gaffe dans cette partie : continue à vérifier chaque coup ainsi.',
    graded: { mistake: 'une erreur', blunder: 'une gaffe', 'missed-win': 'un gain manqué' },
    lesson: (m: Moment, graded: string) =>
      `${m.move} était ${graded} : ${m.bestMove} était meilleur.`,
    missed: (term: string) => ` Idée à repérer : ${term}.`,
    allowed: (term: string) => ` Ton coup permettait ceci : ${term}.`,
    clock: ' Ta pendule était basse : garde du temps en ouverture pour ces moments-là.',
  },
} as const;

const lessonTerms = (motifs: readonly string[], lang: Language) =>
  terms(
    motifs.filter((motif) => !PLAIN_MOTIFS.has(motif) && !ENDGAME_MOTIFS.has(motif)),
    lang,
  );

/** Lessons written from the engine facts alone, when no model answers. */
export function factsSummary(game: SummaryGame, lang: Language): string[] {
  const f = FACTS[lang];
  const moments = keyMoments(game, lang)
    .sort((a, b) => b.mistake.drop - a.mistake.drop)
    .slice(0, SUMMARY_LESSONS)
    .sort((a, b) => a.mistake.ply - b.mistake.ply);
  if (moments.length === 0) return [f.clean];
  return moments.map((m) => factsLesson(m, lang));
}

/** One mistake as a facts lesson: the move, the better one and the idea behind it. */
export function factsLesson(m: Moment, lang: Language): string {
  const f = FACTS[lang];
  const { classification, missedMotifs, allowedMotifs, timeTrouble } = m.mistake;
  const graded =
    (f.graded as Partial<Record<MoveClass, string>>)[classification] ?? grade(classification, lang);
  const [missed] = lessonTerms(missedMotifs, lang);
  const [allowed] = lessonTerms(allowedMotifs, lang);
  return (
    f.lesson(m, graded) +
    (missed ? f.missed(missed) : allowed ? f.allowed(allowed) : '') +
    (timeTrouble ? f.clock : '')
  );
}
