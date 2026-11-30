import { playMove, type EnginePool } from '@sparring/engine';
import { scoreToCp } from '@sparring/shared';

export interface PlayEngine {
  play(fen: string, options: { elo: number; movetimeMs: number }): Promise<string | null>;
  /** Centipawns from the side to move's point of view. */
  evaluate(fen: string): Promise<number>;
}

export function poolEngine(pool: EnginePool): PlayEngine {
  return {
    play: (fen, { elo, movetimeMs }) => playMove(pool, fen, { elo, movetimeMs, priority: 'live' }),
    evaluate: async (fen) => {
      const analysis = await pool.analyse(fen, { limit: { depth: 12 } }, 'live');
      const score = analysis.lines[0]?.score;
      return score ? scoreToCp(score) : 0;
    },
  };
}
