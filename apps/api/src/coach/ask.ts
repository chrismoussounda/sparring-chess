import { lineToSan, type Coach, type CoachResult } from '@sparring/coach';
import {
  englishSan,
  negateScore,
  OPENING_IDEAS,
  OPENING_TRAPS,
  type CoachTone,
  type Language,
} from '@sparring/shared';
import { positionFacts } from '@sparring/tactics';
import { Chess } from 'chess.js';
import type { LineEngine } from './gameCoach.js';

const MULTI_PV = 3;
const MAX_ASKED_MOVES = 2;
const HISTORY_PLIES = 8;
const LINE_PLIES = 8;

export interface AskRequest {
  fen: string;
  question: string;
  /** Moves of the game so far in SAN, oldest first. */
  history: readonly string[];
  lang: Language;
  tone: CoachTone;
  rating?: number;
  subject: string;
  about?: StudyRef;
}

export interface StudyRef {
  kind: 'trap' | 'idea';
  id: string;
}

/** The fixed text of a trap or idea card, looked up here so the client cannot write the prompt. */
export function studyContext({ kind, id }: StudyRef, lang: Language) {
  if (kind === 'trap') {
    const trap = OPENING_TRAPS.find((t) => t.id === id);
    if (!trap) return undefined;
    const text = trap.text[lang];
    return { name: text.name, text: `${text.idea} ${text.lesson}`, line: trap.line.split(' ') };
  }
  const idea = OPENING_IDEAS.find((i) => i.id === id);
  if (!idea) return undefined;
  const text = idea.text[lang];
  return {
    name: text.title,
    text: `${text.plan} ${text.structure} ${text.watch}`,
    line: idea.line.split(' '),
  };
}

/** Moves the question names that are legal in the position, in English SAN. */
export function namedMoves(fen: string, question: string, lang: Language) {
  const legal = new Map(
    new Chess(fen).moves({ verbose: true }).map((m) => [m.san.replace(/[+#]/g, ''), m]),
  );
  const named = (question.match(/[A-Za-z0-9=+#-]+/g) ?? [])
    .map((token) => englishSan(token, lang).replace(/[+#]/g, ''))
    .filter((san) => legal.has(san));
  return [...new Set(named)].slice(0, MAX_ASKED_MOVES).map((san) => legal.get(san)!);
}

export async function askCoach(
  engine: LineEngine,
  coach: Coach,
  request: AskRequest,
  onText?: (delta: string) => void,
): Promise<CoachResult> {
  const { fen, question, lang, tone } = request;
  const [lines, asked] = await Promise.all([
    engine.lines(fen, MULTI_PV),
    Promise.all(
      namedMoves(fen, question, lang).map(async (move) => {
        const [best] = await engine.lines(move.after, 1);
        return {
          move: move.san,
          reply: best ? lineToSan(move.after, best.moves.slice(0, 6)) : [],
          score: best ? negateScore(best.score) : { cp: 0 },
        };
      }),
    ),
  ]);
  const facts = positionFacts(fen);
  const study = request.about && studyContext(request.about, lang);
  return coach.ask(
    {
      fen,
      question,
      history: request.history.slice(-HISTORY_PLIES),
      lines: lines.map((line) => ({
        moves: lineToSan(fen, line.moves.slice(0, LINE_PLIES)),
        score: line.score,
      })),
      asked,
      hanging: facts.hanging,
      threats: facts.threats,
      ...(study && { study }),
    },
    { lang, tone, subject: request.subject, ...(request.rating && { rating: request.rating }) },
    onText,
  );
}
