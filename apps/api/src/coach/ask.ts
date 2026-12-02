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
const MAX_EARLIER_POSITIONS = 40;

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
  /** The side the player studies it with. */
  color?: 'white' | 'black';
}

/** The fixed text of a trap or idea card, looked up here so the client cannot write the prompt. */
export function studyContext({ kind, id, color }: StudyRef, lang: Language) {
  const player = color && { player: color };
  if (kind === 'trap') {
    const trap = OPENING_TRAPS.find((t) => t.id === id);
    if (!trap) return undefined;
    const text = trap.text[lang];
    return {
      name: text.name,
      text: `${text.idea} ${text.lesson}`,
      line: trap.line.split(' '),
      ...player,
    };
  }
  const idea = OPENING_IDEAS.find((i) => i.id === id);
  if (!idea) return undefined;
  const text = idea.text[lang];
  return {
    name: text.title,
    text: `${text.plan} ${text.structure} ${text.watch}`,
    line: idea.line.split(' '),
    ...player,
  };
}

export interface NamedMove {
  san: string;
  /** The position the move is played from: the current one, or an earlier one of the line. */
  before: string;
  after: string;
  /** The move played instead from `before`, when the question asks about an earlier position. */
  instead?: string;
}

const sanKey = (san: string) => san.replace(/[x+#]/g, '');

/** "bf7" or "Bf7" as typed, read as the SAN keys it may mean. */
function tokenKeys(token: string, lang: Language) {
  const keys = [sanKey(englishSan(token, lang))];
  if (/^[a-z]/.test(token)) {
    keys.push(sanKey(englishSan(token[0]!.toUpperCase() + token.slice(1), lang)));
  }
  return keys;
}

/**
 * Moves the question names, in English SAN. A move that is not legal now is looked for earlier in
 * the line ("what if Bxf7 instead of Nxf7"): first where the move played reached the same square.
 * A move already played in the line ("why did I play Nf3?") is about the game, not an alternative.
 */
export function namedMoves(
  fen: string,
  question: string,
  lang: Language,
  history: readonly string[] = [],
): NamedMove[] {
  const line = linePositions(fen, history);
  const played = new Set(line.map(({ played }) => sanKey(played.san)));
  const positions = line.slice(-MAX_EARLIER_POSITIONS).map(({ before, played }) => ({
    played,
    moves: legalByKey(before),
  }));
  const current = legalByKey(fen);
  const tokens = question.match(/[A-Za-z0-9=+#-]+/g) ?? [];
  const now: NamedMove[] = [];
  const sameSquare: NamedMove[] = [];
  const earlier: NamedMove[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    for (const key of tokenKeys(token, lang)) {
      const move = current.get(key);
      if (move) {
        add(now, { san: move.san, before: fen, after: move.after });
        break;
      }
      if (played.has(key)) break;
      const found = positions
        .map(({ moves, played }) => ({ played, move: moves.get(key) }))
        .filter(({ move, played }) => move && move.san !== played.san)
        .map(({ move, played }) => ({ move: move!, played }));
      const best = found.find(({ move, played }) => move.to === played.to) ?? found.at(-1);
      if (best) {
        add(best.move.to === best.played.to ? sameSquare : earlier, {
          san: best.move.san,
          before: best.move.before,
          after: best.move.after,
          instead: best.played.san,
        });
        break;
      }
    }
  }
  const picked = now.length + sameSquare.length > 0 ? [...now, ...sameSquare] : earlier;
  return picked.slice(0, MAX_ASKED_MOVES);

  function add(list: NamedMove[], move: NamedMove) {
    const key = `${move.before}|${move.san}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(move);
  }
}

function legalByKey(fen: string) {
  return new Map(new Chess(fen).moves({ verbose: true }).map((m) => [sanKey(m.san), m]));
}

/** Each earlier position of the line with the move played there, when the line leads to `fen`. */
function linePositions(fen: string, history: readonly string[]) {
  const chess = new Chess();
  const positions: { before: string; played: { san: string; to: string } }[] = [];
  try {
    for (const san of history) {
      const before = chess.fen();
      const move = chess.move(san);
      positions.push({ before, played: { san: move.san, to: move.to } });
    }
  } catch {
    return [];
  }
  const board = (f: string) => f.split(' ').slice(0, 4).join(' ');
  return board(chess.fen()) === board(fen) ? positions : [];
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
      namedMoves(fen, question, lang, request.history).map(async (move) => {
        const [best] = await engine.lines(move.after, 1);
        return {
          move: move.san,
          ...(move.instead && { before: move.before, instead: move.instead }),
          reply: best ? lineToSan(move.after, best.moves.slice(0, 6)) : [],
          score: best ? negateScore(best.score) : { cp: 0 },
        };
      }),
    ),
  ]);
  // A question only about earlier positions of the line: the board now would mislead the coach.
  const earlier = asked.length > 0 && asked.every((move) => move.instead);
  const facts = earlier ? { hanging: [], threats: [] } : positionFacts(fen);
  const study = request.about && studyContext(request.about, lang);
  return coach.ask(
    {
      fen,
      question,
      history: request.history.slice(-HISTORY_PLIES),
      lines: (earlier ? [] : lines).map((line) => ({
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
