import type { EnginePool, Priority } from './pool.js';
import { MAX_UCI_ELO, MIN_UCI_ELO, pickWeakMove, weakPlayParams } from '@sparring/shared';

export interface PlayOptions {
  elo: number;
  movetimeMs?: number;
  priority?: Priority;
  random?: () => number;
}

export function playMove(
  pool: EnginePool,
  fen: string,
  options: PlayOptions,
): Promise<string | null> {
  const { elo, movetimeMs = 500, priority = 'live', random } = options;

  return pool.withEngine(async (engine) => {
    // Root moves are filtered through the tablebases before strength is limited, so a weak
    // opponent would never spoil a won endgame.
    const tablebases = engine.usesTablebases;
    if (tablebases) await engine.setOptions({ SyzygyProbeLimit: 0 });
    try {
      if (elo < MIN_UCI_ELO) {
        const params = weakPlayParams(elo);
        const analysis = await engine.analyse(fen, {
          limit: { depth: params.depth },
          multiPv: params.multiPv,
        });
        return pickWeakMove(analysis.lines, elo, random) ?? analysis.bestMove;
      }

      await engine.setOptions({
        UCI_LimitStrength: true,
        UCI_Elo: Math.min(Math.round(elo), MAX_UCI_ELO),
      });
      try {
        return (await engine.analyse(fen, { limit: { movetimeMs } })).bestMove;
      } finally {
        if (engine.alive) await engine.setOptions({ UCI_LimitStrength: false });
      }
    } finally {
      if (tablebases && engine.alive) await engine.setOptions({ SyzygyProbeLimit: 7 });
    }
  }, priority);
}
