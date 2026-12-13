import type { Coach, CoachOptions } from '@sparring/coach';
import { lineToSan } from '@sparring/coach';
import {
  negateScore,
  parseUci,
  type ExplorerPosition,
  type FixLine,
  type FixLinesView,
  type HabitFix,
  type Score,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import type { LineEngine } from '../coach/gameCoach.js';

/** Moves of the engine line after the fix, the fix included. */
const ENGINE_PLIES = 6;
const MAX_REPLIES = 3;
/** Replies rarer than this are not worth a line of their own. */
const MIN_SHARE = 0.05;

export interface FixLinesDeps {
  engine: LineEngine;
  coach: Coach;
  /** The Lichess explorer at the player's level; null when it is not configured. */
  explorer: ((fen: string) => Promise<ExplorerPosition>) | null;
}

const play = (fen: string, moves: readonly string[]) => {
  const chess = new Chess(fen);
  for (const uci of moves) chess.move(parseUci(uci));
  return chess.fen();
};

const gamesOf = (m: { white: number; draws: number; black: number }) => m.white + m.draws + m.black;

interface Draft extends Omit<FixLine, 'text'> {
  score: Score | null;
}

const bestLine = (engine: LineEngine, fen: string) =>
  engine.lines(fen, 1).then(
    ([best]) => best,
    () => undefined,
  );

async function engineLine(fen: string, fix: string, engine: LineEngine): Promise<Draft> {
  const best = await bestLine(engine, play(fen, [fix]));
  const uci = [fix, ...(best?.moves ?? [])].slice(0, ENGINE_PLIES);
  return {
    kind: 'engine',
    uci,
    san: lineToSan(fen, uci),
    games: null,
    share: null,
    score: best ? negateScore(best.score) : null,
  };
}

async function playedLines(
  fen: string,
  fix: string,
  { engine, explorer }: FixLinesDeps,
): Promise<Draft[]> {
  if (!explorer) return [];
  const afterFix = play(fen, [fix]);
  const position = await explorer(afterFix).catch(() => null);
  if (!position) return [];
  const total = position.moves.reduce((sum, m) => sum + gamesOf(m), 0);
  const replies = [...position.moves]
    .sort((a, b) => gamesOf(b) - gamesOf(a))
    .filter((m) => total > 0 && gamesOf(m) / total >= MIN_SHARE)
    .slice(0, MAX_REPLIES);
  return Promise.all(
    replies.map(async (reply) => {
      const answer = await bestLine(engine, play(afterFix, [reply.uci]));
      const uci = [fix, reply.uci, ...(answer?.moves.slice(0, 1) ?? [])];
      return {
        kind: 'played' as const,
        uci,
        san: lineToSan(fen, uci),
        games: gamesOf(reply),
        share: gamesOf(reply) / total,
        score: answer?.score ?? null,
      };
    }),
  );
}

/** The engine's line after a fix and the replies people play to it, each explained by the coach. */
export async function fixLines(
  fix: Pick<HabitFix, 'line' | 'habit' | 'fix'>,
  deps: FixLinesDeps,
  options: CoachOptions,
): Promise<FixLinesView> {
  const fen = play(new Chess().fen(), fix.line);
  const drafts = [
    await engineLine(fen, fix.fix.uci, deps.engine),
    ...(await playedLines(fen, fix.fix.uci, deps)),
  ];
  const before = lineToSan(new Chess().fen(), fix.line);
  const texts = await deps.coach.explainFixLines(
    drafts.map(({ score, ...line }, i) => ({
      fen,
      before,
      habit: fix.habit.san,
      habitUci: fix.habit.uci,
      line: line.san,
      kind: line.kind,
      games: line.games,
      share: line.share,
      rank: line.kind === 'played' ? i : null,
      score,
    })),
    options,
  );
  const lines = drafts.map(({ kind, uci, san, games, share }, i) => ({
    kind,
    uci,
    san,
    games,
    share,
    text: texts[i]?.text ?? null,
  }));
  return { fen, lines };
}
