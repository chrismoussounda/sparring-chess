import {
  englishSan,
  STEP_COLORS,
  type CoachStep,
  type Language,
  type StepLine,
} from '@sparring/shared';
import { Chess, type Color, type Square } from 'chess.js';
import type { Perspective, PromptOptions } from './prompts.js';
import { moveFactLines, moveTask } from './prompts.js';
import { allowedMoves, type MoveReport } from './report.js';
import { bareSan, extractMoves, numberedLine } from './san.js';
import { validateMoves } from './validate.js';

export const MIN_STEPS = 2;
export const MAX_STEPS = 4;
const MAX_ARROWS = 3;
const MAX_SQUARES = 4;
const SQUARE = /^[a-h][1-8]$/;

/** The answer the model writes; structured outputs accept no length limits, so code checks them. */
export const STEPS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['steps'],
  properties: {
    steps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'line', 'plies', 'arrows', 'squares'],
        properties: {
          text: { type: 'string' },
          line: { type: 'string', enum: ['played', 'best'] },
          plies: { type: 'integer' },
          arrows: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['from', 'to', 'color'],
              properties: {
                from: { type: 'string' },
                to: { type: 'string' },
                color: { type: 'string', enum: [...STEP_COLORS] },
              },
            },
          },
          squares: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['square', 'color'],
              properties: {
                square: { type: 'string' },
                color: { type: 'string', enum: [...STEP_COLORS] },
              },
            },
          },
        },
      },
    },
  },
} as const;

type ModelStep = Omit<CoachStep, 'fen' | 'lastMove'>;

/** The SAN moves of each line a step can show; the opponent's best answer stays hidden. */
export function stepLines(
  report: MoveReport,
  perspective: Perspective,
): Record<StepLine, readonly string[]> {
  return {
    played: perspective === 'player' ? [report.played.san, ...report.reply] : [report.played.san],
    best: report.bestLine,
  };
}

const STEPS_TASK: Record<Language, (played: string, best: string) => string> = {
  en: (played, best) =>
    [
      `Explain it in ${MIN_STEPS} to ${MAX_STEPS} steps that the player goes through one by one on the board, like a coach pointing at the pieces.`,
      'Each step has one short sentence of at most 20 words (`text`) and the position it shows: `line` and `plies` say how many moves of that line are played on the board, 0 being the position before the move.',
      'The sentence talks about that position: it may name the moves that led to it and the next move of the line, never moves further on. To go further, add a step.',
      `- line "played": ${played}`,
      `- line "best": ${best}`,
      `On that position, draw at most ${MAX_ARROWS} arrows, each from a piece to a square it attacks or can move to, or along the move just played, and mark at most ${MAX_SQUARES} squares.`,
      'Colours: "good" a good move, "danger" a threat or a mistake, "idea" the main idea, "plan" the opponent\'s plan.',
      'Usually: what the move does or allows, then the better move and why it works; end the last step with a short tip.',
      'The first step says plainly that the move was played in the game, never as a move that could be played.',
      'Do not mention the engine and never quote evaluation numbers.',
    ].join('\n'),
  fr: (played, best) =>
    [
      `Explique-le en ${MIN_STEPS} à ${MAX_STEPS} étapes que le joueur parcourt une à une sur l'échiquier, comme un entraîneur qui montre les pièces.`,
      "Chaque étape a une phrase courte de 20 mots au plus (`text`) et la position qu'elle montre : `line` et `plies` disent combien de coups de cette variante sont joués sur l'échiquier, 0 étant la position avant le coup.",
      'La phrase parle de cette position : elle peut citer les coups qui y mènent et le coup suivant de la variante, jamais des coups plus loin. Pour aller plus loin, ajoute une étape.',
      `- variante "played" : ${played}`,
      `- variante "best" : ${best}`,
      `Sur cette position, trace au plus ${MAX_ARROWS} flèches, chacune d'une pièce vers une case qu'elle attaque ou où elle peut aller, ou le long du coup qui vient d'être joué, et marque au plus ${MAX_SQUARES} cases.`,
      'Couleurs : "good" un bon coup, "danger" une menace ou une erreur, "idea" l\'idée principale, "plan" le plan adverse.',
      'En général : ce que le coup fait ou permet, puis le meilleur coup et pourquoi il marche ; termine la dernière étape par un court conseil.',
      'La première étape dit clairement que ce coup a été joué dans la partie, jamais comme un coup possible.',
      'Ne parle pas du moteur et ne cite jamais de chiffres d’évaluation.',
    ].join('\n'),
};

function describeLine(fen: string, sans: readonly string[], lang: Language): string {
  if (sans.length === 0) return lang === 'en' ? '(no moves)' : '(aucun coup)';
  const n = sans.length;
  const moves = lang === 'en' ? `${n} move${n > 1 ? 's' : ''}` : `${n} coup${n > 1 ? 's' : ''}`;
  return `${numberedLine(fen, sans, lang)} (${moves})`;
}

export function stepsPrompt(
  report: MoveReport,
  perspective: Perspective,
  options: PromptOptions,
): string {
  const lines = stepLines(report, perspective);
  return [
    ...moveFactLines(report, options),
    '',
    moveTask(perspective, options.lang),
    STEPS_TASK[options.lang](
      describeLine(report.fen, lines.played, options.lang),
      describeLine(report.fen, lines.best, options.lang),
    ),
  ].join('\n');
}

const flipTurn = (fen: string) => {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return parts.join(' ');
};

function reaches(chess: Chess, from: Square, to: Square, color: Color): boolean {
  if (chess.attackers(to, color).includes(from)) return true;
  const board =
    color === chess.turn()
      ? chess
      : (() => {
          try {
            return new Chess(flipTurn(chess.fen()));
          } catch {
            return null;
          }
        })();
  return !!board?.moves({ square: from, verbose: true }).some((m) => m.to === to);
}

const ERRORS = {
  en: {
    text: 'its sentence is empty',
    moves: (moves: string) => `its sentence writes moves that are not in the lines (${moves})`,
    plies: (max: number) => `plies must be between 0 and ${max}`,
    ahead: (moves: string) =>
      `its sentence writes moves after the next one on the board (${moves}): raise plies or add a step`,
    arrows: `it has more than ${MAX_ARROWS} arrows`,
    squares: `it marks more than ${MAX_SQUARES} squares`,
    square: (square: string) => `${square} is not a square`,
    arrow: (from: string, to: string) =>
      `the arrow ${from}-${to} is neither a move nor an attack of a piece in that position`,
  },
  fr: {
    text: 'sa phrase est vide',
    moves: (moves: string) => `sa phrase écrit des coups absents des variantes (${moves})`,
    plies: (max: number) => `plies doit être entre 0 et ${max}`,
    ahead: (moves: string) =>
      `sa phrase écrit des coups au-delà du coup suivant sur l'échiquier (${moves}) : augmente plies ou ajoute une étape`,
    arrows: `elle a plus de ${MAX_ARROWS} flèches`,
    squares: `elle marque plus de ${MAX_SQUARES} cases`,
    square: (square: string) => `${square} n'est pas une case`,
    arrow: (from: string, to: string) =>
      `la flèche ${from}-${to} n'est ni un coup ni une attaque d'une pièce dans cette position`,
  },
} as const;

export interface CheckedSteps {
  steps: CoachStep[];
  /** One line per dropped step, for the retry. */
  errors: string[];
}

function checkStep(
  step: ModelStep,
  report: MoveReport,
  lines: Record<StepLine, readonly string[]>,
  lang: Language,
): { step: CoachStep } | { error: string } {
  const e = ERRORS[lang];
  const text = step.text.trim();
  if (!text) return { error: e.text };
  const moves = validateMoves(text, allowedMoves(report), lang);
  if (!moves.ok) return { error: e.moves(moves.invented.join(', ')) };
  const line = lines[step.line];
  if (!Number.isInteger(step.plies) || step.plies < 0 || step.plies > line.length) {
    return { error: e.plies(line.length) };
  }
  const shown = line.map(bareSan);
  const ahead = extractMoves(text, lang).filter(
    (move) => shown.indexOf(bareSan(englishSan(move, lang))) > step.plies,
  );
  if (ahead.length > 0) return { error: e.ahead([...new Set(ahead)].join(', ')) };
  if (step.arrows.length > MAX_ARROWS) return { error: e.arrows };
  if (step.squares.length > MAX_SQUARES) return { error: e.squares };

  const chess = new Chess(report.fen);
  let lastMove: string | null = null;
  for (const san of line.slice(0, step.plies)) {
    const move = chess.move(san);
    lastMove = move.from + move.to + (move.promotion ?? '');
  }
  for (const { square } of step.squares) {
    if (!SQUARE.test(square)) return { error: e.square(square) };
  }
  for (const { from, to } of step.arrows) {
    if (!SQUARE.test(from)) return { error: e.square(from) };
    if (!SQUARE.test(to)) return { error: e.square(to) };
    if (lastMove?.startsWith(from + to)) continue;
    const piece = chess.get(from as Square);
    if (!piece || !reaches(chess, from as Square, to as Square, piece.color)) {
      return { error: e.arrow(from, to) };
    }
  }
  return {
    step: {
      text,
      line: step.line,
      plies: step.plies,
      arrows: step.arrows.map(({ from, to, color }) => ({ from, to, color })),
      squares: step.squares.map(({ square, color }) => ({ square, color })),
      fen: chess.fen(),
      lastMove,
    },
  };
}

const STEP_LABEL: Record<Language, (n: number) => string> = {
  en: (n) => `Step ${n}`,
  fr: (n) => `Étape ${n}`,
};

/** Parses the model's answer and keeps the steps whose moves, arrows and squares hold. */
export function checkSteps(
  answer: string,
  report: MoveReport,
  perspective: Perspective,
  lang: Language,
): CheckedSteps {
  let parsed: { steps?: ModelStep[] };
  try {
    parsed = JSON.parse(answer) as { steps?: ModelStep[] };
  } catch {
    return {
      steps: [],
      errors: [
        lang === 'en' ? 'The answer is not valid JSON.' : 'La réponse n’est pas du JSON valide.',
      ],
    };
  }
  const lines = stepLines(report, perspective);
  const steps: CoachStep[] = [];
  const errors: string[] = [];
  (parsed.steps ?? []).slice(0, MAX_STEPS).forEach((step, i) => {
    const checked = checkStep(step, report, lines, lang);
    if ('step' in checked) steps.push(checked.step);
    else errors.push(`${STEP_LABEL[lang](i + 1)}: ${checked.error}.`);
  });
  if (steps.length + errors.length < MIN_STEPS) {
    errors.push(
      lang === 'en'
        ? `Write ${MIN_STEPS} to ${MAX_STEPS} steps.`
        : `Écris ${MIN_STEPS} à ${MAX_STEPS} étapes.`,
    );
  }
  return { steps, errors };
}

export const stepsText = (steps: readonly CoachStep[]) => steps.map((s) => s.text).join(' ');
