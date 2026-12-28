import type { CampProgramRow, ThrownWinRow } from '@sparring/db';
import {
  CAMP_HELPS,
  CAMP_RESIGN_MOVES,
  START_FEN,
  toChesscomRapid,
  openingById,
  openingRoot,
  replay,
  type CampGame,
  type CampGameResult,
  type RepertoireColor,
} from '@sparring/shared';
import { createHash } from 'node:crypto';

const MIN_ELO = 400;
const MAX_ELO = 3000;

/** The same moves are the same game: sent twice, or imported under another id. */
export const gameKey = (moves: readonly string[]) =>
  createHash('sha256').update(moves.join(' ')).digest('hex').slice(0, 24);

export const winKey = ({ moves }: Pick<ThrownWinRow, 'moves'>) => gameKey(moves);

const solvedKeys = ({ attempts }: Pick<CampProgramRow, 'attempts'>, stage: string) =>
  new Set(attempts.filter((a) => a.stage === stage && a.success).map((a) => a.key));

export const countSolved = (row: Pick<CampProgramRow, 'attempts'>, stage: string) =>
  solvedKeys(row, stage).size;

/** The thrown wins not won again yet: those not tried first, then the one tried longest ago. */
export function openWins(
  row: Pick<CampProgramRow, 'attempts'>,
  wins: readonly ThrownWinRow[],
): ThrownWinRow[] {
  const solved = solvedKeys(row, 'finish');
  const lastTry = new Map(
    row.attempts.flatMap((a, i): [string, number][] => (a.stage === 'finish' ? [[a.key, i]] : [])),
  );
  const rank = (win: ThrownWinRow) => lastTry.get(winKey(win)) ?? -1;
  return [...new Map(wins.map((win) => [winKey(win), win])).values()]
    .filter((win) => !solved.has(winKey(win)))
    .sort((a, b) => rank(a) - rank(b));
}

const eloOf = (rating: number) => Math.min(MAX_ELO, Math.max(MIN_ELO, toChesscomRapid(rating)));

export function openingGame(
  row: CampProgramRow,
  { opening, color }: { opening: string; color: RepertoireColor },
): CampGame {
  const played = countSolved(row, 'play');
  return {
    key: null,
    color,
    moves: [...openingRoot(openingById(opening)!)],
    elo: eloOf(row.rating),
    help: CAMP_HELPS[Math.min(played, CAMP_HELPS.length - 1)]!,
    from: null,
  };
}

export const winGame = (row: CampProgramRow, win: ThrownWinRow): CampGame => ({
  key: winKey(win),
  color: win.color,
  moves: win.moves,
  elo: eloOf(row.rating),
  help: 'verdict',
  from: { white: win.white, black: win.black, playedAt: win.playedAt.toISOString() },
});

const startsWith = (moves: readonly string[], start: readonly string[]) =>
  moves.length > start.length && start.every((uci, i) => moves[i] === uci);

/** Whether the moves are a game of the stage played to its end; null when they are not. */
export function judgeGame(
  { stage, moves, resigned = false }: Pick<CampGameResult, 'stage' | 'moves' | 'resigned'>,
  start: readonly string[],
  color: RepertoireColor,
): { success: boolean } | null {
  if (!startsWith(moves, start)) return null;
  let chess;
  try {
    chess = replay(START_FEN, moves).chess;
  } catch {
    return null;
  }
  const over = chess.isGameOver();
  if (stage === 'play') {
    const own = moves.slice(start.length).filter((_, i) => {
      const white = (start.length + i) % 2 === 0;
      return white === (color === 'white');
    }).length;
    return over || (resigned && own >= CAMP_RESIGN_MOVES) ? { success: true } : null;
  }
  if (!over && !resigned) return null;
  const mated = chess.turn() === 'w' ? 'white' : 'black';
  return { success: chess.isCheckmate() && mated !== color };
}
