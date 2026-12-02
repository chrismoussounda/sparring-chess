import type { EngineLine } from '@sparring/coach';
import { playMove, sampleHumanMove, type EnginePool, type Maia3Client } from '@sparring/engine';
import {
  scoreToCp,
  timeClassOfControl,
  toLichess,
  type Personality,
  type TimeControl,
} from '@sparring/shared';

export interface PlayRequest {
  /** The opponent's rating, on the chess.com scale the player knows. */
  elo: number;
  movetimeMs: number;
  personality: Personality;
  timeControl: TimeControl;
  /** The whole game, since Maia-3 reads the positions before the current one. */
  startFen: string;
  moves: string[];
}

export interface PlayEngine {
  play(fen: string, request: PlayRequest): Promise<string | null>;
  /** Centipawns from the side to move's point of view. */
  evaluate(fen: string): Promise<number>;
}

export interface PoolEngineDeps {
  maia?: Maia3Client | null;
  random?: () => number;
  onMaiaError?: (error: unknown) => void;
}

export function poolEngine(
  pool: EnginePool,
  { maia, random = Math.random, onMaiaError }: PoolEngineDeps = {},
): PlayEngine {
  return {
    play: async (fen, { elo, movetimeMs, personality, timeControl, startFen, moves }) => {
      if (personality === 'full') {
        return (await pool.analyse(fen, { limit: { movetimeMs } }, 'live')).bestMove;
      }
      if (personality === 'human' && maia) {
        try {
          // Maia-3 learned from Lichess games, whose ratings run higher than chess.com's.
          const rating = toLichess(elo, timeClassOfControl(timeControl));
          const [policy] = await maia.policy([
            { fen: startFen, moves, eloSelf: rating, eloOppo: rating },
          ]);
          const move = policy && sampleHumanMove(policy.moves, random);
          if (move) return move;
        } catch (error) {
          onMaiaError?.(error);
        }
      }
      return playMove(pool, fen, { elo, movetimeMs, priority: 'live', random });
    },
    evaluate: async (fen) => {
      const analysis = await pool.analyse(fen, { limit: { depth: 12 } }, 'live');
      const score = analysis.lines[0]?.score;
      return score ? scoreToCp(score) : 0;
    },
  };
}

/** Engine lines for the coach, searched in the live lane so they keep up with the game. */
export function poolLines(pool: EnginePool, depth: number) {
  return {
    lines: async (fen: string, multiPv: number): Promise<EngineLine[]> => {
      const analysis = await pool.analyse(fen, { limit: { depth }, multiPv }, 'live');
      return analysis.lines.map((line) => ({ moves: line.pv, score: line.score }));
    },
  };
}
