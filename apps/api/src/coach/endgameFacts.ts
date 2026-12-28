import { lineToSan, type EndgameFacts } from '@sparring/coach';
import {
  ENDGAME_LESSONS,
  TABLEBASE_MAX_PIECES,
  parseUci,
  pieceCount,
  tablebaseOutcome,
  type Language,
  type TablebaseOutcome,
  type TablebasePosition,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { LineEngine } from './gameCoach.js';

const MAX_KEEP = 8;
const MAX_SPOIL = 3;
const REPLY_PLIES = 4;
/** The player waits: past this the coach answers from the engine's lines alone. */
const PROBE_MS = 4000;

/** What the tablebase says of a position of few pieces; null when it has no answer. */
export async function endgameFacts(
  engine: LineEngine,
  fen: string,
  lang: Language,
): Promise<EndgameFacts | null> {
  if (!engine.probe || pieceCount(fen) > TABLEBASE_MAX_PIECES) return null;
  const position = await inTime(engine.probe(fen));
  if (!position?.moves.length || position.category === 'unknown') return null;
  const outcome = tablebaseOutcome(position.category);
  const keep = position.moves.filter((move) => tablebaseOutcome(move.category) === outcome);
  const spoil = position.moves.filter((move) => tablebaseOutcome(move.category) !== outcome);
  const method = lessonMethod(fen, outcome, lang);
  return {
    outcome,
    keep: keep.slice(0, MAX_KEEP).map((move) => move.san),
    spoil: await Promise.all(
      spoil.slice(0, MAX_SPOIL).map(async ({ uci, san }) => {
        const chess = new Chess(fen);
        chess.move(parseUci(uci));
        const after = chess.fen();
        const [best] = chess.isGameOver() ? [] : await engine.lines(after, 1);
        return { move: san, reply: lineToSan(after, best?.moves.slice(0, REPLY_PLIES) ?? []) };
      }),
    ),
    ...(method && { method }),
  };
}

/** The pieces of the side to move, then those of the other one. */
function men(fen: string): string {
  const [board = '', turn] = fen.split(' ');
  const letters = [...board.replace(/[^a-z]/gi, '')].sort();
  const white = letters.filter((c) => c < 'a').join('');
  const black = letters
    .filter((c) => c >= 'a')
    .join('')
    .toUpperCase();
  return turn === 'w' ? `${white}|${black}` : `${black}|${white}`;
}

/** The methods of the lessons on the same pieces with the same result, each with its position. */
function lessonMethod(fen: string, outcome: TablebaseOutcome, lang: Language): string {
  return ENDGAME_LESSONS.filter((lesson) => lesson.goal === outcome && men(lesson.fen) === men(fen))
    .map((lesson) => `${lesson.text[lang].method} (${lesson.fen})`)
    .join(' / ');
}

async function inTime(
  answer: Promise<TablebasePosition | null>,
): Promise<TablebasePosition | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), PROBE_MS);
  });
  return Promise.race([answer.catch(() => null), late]).finally(() => clearTimeout(timer));
}
