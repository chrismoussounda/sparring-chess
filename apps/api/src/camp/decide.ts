import type { CampAttemptRow } from '@sparring/db';
import {
  BROKEN_PRINCIPLES,
  DECIDE_REPLIES,
  START_FEN,
  WIN_DROP,
  judgeCampMove,
  judgedText,
  lineEnds,
  negateScore,
  parseUci,
  positionAfter,
  positionKey,
  repertoireLines,
  replay,
  winPercent,
  type CampDecideAnswer,
  type CampDecision,
  type Language,
  type RepertoireColor,
  type RepertoireMove,
  type Score,
} from '@sparring/shared';
import { movePrinciples, refutation } from '@sparring/tactics';
import { Chess } from 'chess.js';
import { usualReplies, type BuildSources } from './buildLines.js';
import { briefOf, describeReply } from './turn.js';

export type DecideSources = Pick<BuildSources, 'engine' | 'players' | 'human'>;

interface Option {
  uci: string;
  san: string;
  /** Win points the move loses. */
  drop: number;
}

export interface Question {
  slot: string;
  moves: string[];
  /** The best move first. */
  options: Option[];
}

/** Moves the engine compares at once: enough that some of them are wrong. */
const COMPARED = 8;
const MAX_WRONG = 2;
const MAX_COMMON = 5;
const MIN_REPLY_SHARE = 0.03;
/** A wrong move this common at the rating is one the player could play. */
const MIN_WRONG_SHARE = 0.05;

const fenAfter = (moves: readonly string[]) => replay(START_FEN, moves).chess.fen();

/**
 * Every place a question can come from: each end of a line with the opponent's most usual reply,
 * then each with their second, and so on. A slot names the reply by its rank, so it stays the same
 * question when the shares of the replies change a little.
 */
export const decideSlots = (lines: readonly RepertoireMove[]): string[] => {
  const ends = lineEnds(lines).map((move) => positionAfter(move.position, move.uci));
  return Array.from({ length: DECIDE_REPLIES }, (_, rank) =>
    ends.map((end) => `${rank}|${end}`),
  ).flat();
};

/** The slots not decided well yet: the new ones first, then the missed ones, longest ago first. */
export function openSlots(slots: readonly string[], attempts: readonly CampAttemptRow[]): string[] {
  const tries = attempts.filter((attempt) => attempt.stage === 'decide');
  const solved = new Set(tries.filter((a) => a.success).map((a) => a.key));
  const lastTry = new Map(tries.map((attempt, i) => [attempt.key, i]));
  return slots
    .filter((slot) => !solved.has(slot))
    .sort((a, b) => (lastTry.get(a) ?? -1) - (lastTry.get(b) ?? -1));
}

/** The question of a slot; null when its position asks nothing, as when every move is as good. */
export async function questionAt(
  lines: readonly RepertoireMove[],
  slot: string,
  sources: DecideSources,
): Promise<Question | null> {
  if (!decideSlots(lines).includes(slot)) return null;
  const cut = slot.indexOf('|');
  const end = slot.slice(cut + 1);
  const line = repertoireLines(lines).find((moves) => {
    const last = moves.at(-1)!;
    return last.own && positionAfter(last.position, last.uci) === end;
  });
  if (!line) return null;
  const start = line.map((move) => move.uci);
  const reply = await replyAt(end, start, Number(slot.slice(0, cut)), sources);
  if (!reply) return null;
  const moves = [...start, reply];
  const { chess } = replay(START_FEN, moves);
  if (chess.isGameOver()) return null;

  const fen = chess.fen();
  const [[best], usual] = await Promise.all([
    sources.engine.lines(fen, 1),
    usualReplies(positionKey(fen), moves, sources).catch(() => new Map<string, number>()),
  ]);
  const right = best?.moves[0];
  if (!right) return null;
  const option = (uci: string, score: Score): Option => ({
    uci,
    san: new Chess(fen).move(parseUci(uci)).san,
    drop: Math.max(0, winPercent(best.score) - winPercent(score)),
  });
  const common = [...usual]
    .filter(([uci, share]) => share >= MIN_WRONG_SHARE && uci !== right)
    .sort(([, x], [, y]) => y - x)
    .slice(0, MAX_COMMON);
  const wrong: Option[] = [];
  for (const [uci] of common) {
    if (wrong.length === MAX_WRONG) break;
    const [answer] = await sources.engine.lines(fenAfter([...moves, uci]), 1);
    const move = answer && option(uci, negateScore(answer.score));
    if (move && move.drop >= WIN_DROP.inaccuracy) wrong.push(move);
  }
  if (wrong.length === 0) {
    // Nobody of the rating goes wrong here: the least bad of the losing moves stand in.
    const compared = await sources.engine.lines(fen, COMPARED);
    const losing = compared.flatMap(({ moves: [uci], score }) =>
      uci && uci !== right ? [option(uci, score)] : [],
    );
    wrong.push(...losing.filter((move) => move.drop >= WIN_DROP.inaccuracy).slice(0, MAX_WRONG));
  }
  return wrong.length > 0 ? { slot, moves, options: [option(right, best.score), ...wrong] } : null;
}

async function replyAt(
  end: string,
  line: readonly string[],
  rank: number,
  sources: DecideSources,
): Promise<string | null> {
  const usual = await usualReplies(end, line, sources).catch(() => new Map<string, number>());
  const known = [...usual]
    .filter(([, share]) => share >= MIN_REPLY_SHARE)
    .sort(([, a], [, b]) => b - a)
    .map(([uci]) => uci);
  if (known[rank]) return known[rank];
  const fen = fenAfter(line);
  if (new Chess(fen).isGameOver()) return null;
  const engine = await sources.engine.lines(fen, DECIDE_REPLIES);
  const rest = engine.flatMap(({ moves: [uci] }) => (uci && !known.includes(uci) ? [uci] : []));
  return rest[rank - known.length] ?? null;
}

export function decisionView(
  { slot, moves, options }: Question,
  color: RepertoireColor,
  lang: Language,
): CampDecision {
  const before = moves.slice(0, -1);
  return {
    slot,
    moves,
    // By square, so that the order says nothing about the answer.
    options: options.map(({ uci, san }) => ({ uci, san })).sort((a, b) => (a.uci < b.uci ? -1 : 1)),
    hint: [
      describeReply(lang, fenAfter(before), moves.at(-1)!, before, undefined).text,
      ...briefOf(lang, fenAfter(moves), moves, color).lines,
    ],
  };
}

/** Null when the move is not one of the question's. */
export async function answerDecision(
  { moves, options }: Question,
  uci: string,
  rating: number,
  lang: Language,
  engine: DecideSources['engine'],
): Promise<CampDecideAnswer | null> {
  const best = options[0]!;
  const chosen = options.find((option) => option.uci === uci);
  if (!chosen) return null;
  const correct = chosen === best;
  const fen = fenAfter(moves);
  // A rule the best move breaks too is no reproach here.
  const excused = new Set(movePrinciples(fen, best.uci, moves));
  const principles = movePrinciples(fen, uci, moves).filter(
    (principle) => !BROKEN_PRINCIPLES.has(principle) || !excused.has(principle),
  );
  const text = judgedText(lang, {
    san: chosen.san,
    verdict: judgeCampMove({ principles, drop: chosen.drop, rating }),
    principles,
    best: best.san,
  });
  return {
    correct,
    best: { uci: best.uci, san: best.san },
    text,
    refutation: correct ? [] : await refuted([...moves, uci], engine),
  };
}

async function refuted(
  moves: readonly string[],
  engine: DecideSources['engine'],
): Promise<string[]> {
  const fen = fenAfter(moves);
  const [reply] = await engine.lines(fen, 1);
  if (!reply) return [];
  const line = refutation(fen, reply.moves, 'mate' in reply.score)?.line ?? [];
  return replay(fen, line).moves.map((move) => move.san);
}
