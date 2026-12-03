import type { EndgameMistakeInsert, EndgameScanPly, EndgameScanStore } from '@sparring/db';
import {
  bestTablebaseMove,
  pieceCount,
  positionKey,
  TABLEBASE_MAX_PIECES,
  tablebaseOutcome,
  type TablebasePosition,
} from '@sparring/shared';

export const SCAN_GAMES_PER_JOB = 20;
// Only moves the engine already saw as costly are probed, so a player's games cost a handful
// of tablebase requests instead of one per endgame move.
export const MIN_WIN_DROP = 5;

export interface EndgameScanDeps {
  store: EndgameScanStore;
  probe: (fen: string) => Promise<TablebasePosition>;
}

export interface EndgameScanResult {
  scanned: number;
  found: number;
  /** Games left unscanned because a probe failed; the next scan tries them again. */
  failed: number;
}

export async function judgeEndgameMove(
  probe: EndgameScanDeps['probe'],
  ply: EndgameScanPly,
): Promise<EndgameMistakeInsert | null> {
  const pieces = pieceCount(ply.fen);
  if (pieces > TABLEBASE_MAX_PIECES || ply.winBefore - ply.winAfter < MIN_WIN_DROP) return null;

  // The trainer starts the position with a fresh 50-move count, so the scan judges it that way.
  const position = await probe(`${positionKey(ply.fen)} 0 1`);
  const played = position.moves.find((move) => move.uci === ply.moveUci);
  const best = bestTablebaseMove(position);
  if (!played || !best || position.category === 'unknown' || played.category === 'unknown') {
    return null;
  }
  const before = tablebaseOutcome(position.category);
  const after = tablebaseOutcome(played.category);
  if (before === 'loss' || after === 'win' || after === before) return null;
  return { ply: ply.ply, fen: ply.fen, played: ply.moveUci, best: best.uci, before, after, pieces };
}

/** On a job's last try a game that still fails counts a failed scan, which puts it last. */
export async function scanEndgames(
  deps: EndgameScanDeps,
  playerId: string,
  { lastTry = false }: { lastTry?: boolean } = {},
): Promise<EndgameScanResult> {
  const games = await deps.store.pendingGames(playerId, SCAN_GAMES_PER_JOB);
  let found = 0;
  let failed = 0;
  for (const game of games) {
    const mistakes: EndgameMistakeInsert[] = [];
    try {
      for (const ply of await deps.store.plies(game)) {
        const mistake = await judgeEndgameMove(deps.probe, ply);
        if (mistake) mistakes.push(mistake);
      }
    } catch {
      failed += 1;
      if (lastTry) await deps.store.failScan(game);
      continue;
    }
    await deps.store.saveScan(game, mistakes);
    found += mistakes.length;
  }
  return { scanned: games.length - failed, found, failed };
}
