import type { EnginePool, Priority } from '@sparring/engine';
import {
  isTablebaseScore,
  LOCAL_TABLEBASE_MAX_PIECES,
  pieceCount,
  type Score,
  type TablebaseCategory,
  type TablebaseMove,
  type TablebasePosition,
} from '@sparring/shared';
import { Chess } from 'chess.js';

const DEPTH = 6;

/**
 * With the root in the tablebase, Stockfish scores a win spoiled by the 50-move rule (or a loss
 * it saves) a few centipawns from zero.
 */
function category(score: Score, rootInTablebase: boolean): TablebaseCategory {
  if ('mate' in score) return score.mate > 0 ? 'win' : 'loss';
  if (isTablebaseScore(score)) return score.cp > 0 ? 'win' : 'loss';
  if (score.cp === 0) return 'draw';
  if (!rootInTablebase) return 'unknown';
  return score.cp > 0 ? 'cursed-win' : 'blessed-loss';
}

const matePlies = (score: Score) =>
  'mate' in score ? (score.mate > 0 ? 2 * score.mate - 1 : 2 * score.mate) : null;

/**
 * Stockfish with the Syzygy files ranks every root move by its tablebase result, so a search
 * over all moves gives each one's result; distances are only known for mates.
 */
export function localTablebase(pool: EnginePool, priority: Priority = 'live') {
  return async (fen: string): Promise<TablebasePosition | null> => {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    if (legal.length === 0) {
      return {
        category: chess.isCheckmate() ? 'loss' : 'draw',
        dtz: null,
        dtm: chess.isCheckmate() ? 0 : null,
        checkmate: chess.isCheckmate(),
        stalemate: chess.isStalemate(),
        moves: [],
        source: 'local',
      };
    }

    const analysis = await pool.analyse(
      fen,
      { limit: { depth: DEPTH }, multiPv: legal.length },
      priority,
    );
    const rootInTablebase = pieceCount(fen) <= LOCAL_TABLEBASE_MAX_PIECES;
    const moves: TablebaseMove[] = [];
    for (const line of analysis.lines) {
      const uci = line.pv[0];
      const move = legal.find((m) => m.lan === uci);
      if (!move) continue;
      moves.push({
        uci: move.lan,
        san: move.san,
        category: category(line.score, rootInTablebase),
        dtz: null,
        dtm: matePlies(line.score),
        checkmate: move.san.endsWith('#'),
        stalemate: false,
      });
    }
    const best = moves[0];
    if (!best || best.category === 'unknown') return null;
    return {
      category: best.category,
      dtz: null,
      dtm: best.dtm,
      checkmate: false,
      stalemate: false,
      moves,
      source: 'local',
    };
  };
}

/** The local files first, up to 5 pieces; Lichess when they have no answer or the engine fails. */
export function localThenLichess(
  local: ((fen: string) => Promise<TablebasePosition | null>) | null,
  lichess: (fen: string) => Promise<TablebasePosition>,
) {
  return async (fen: string): Promise<TablebasePosition> => {
    if (local && pieceCount(fen) <= LOCAL_TABLEBASE_MAX_PIECES) {
      const answer = await local(fen).catch(() => null);
      if (answer) return answer;
    }
    return lichess(fen);
  };
}
