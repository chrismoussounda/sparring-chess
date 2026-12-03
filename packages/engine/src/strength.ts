import type { EnginePool, Priority } from './pool.js';
import { scoreToCp, type AnalysisLine } from '@sparring/shared';

export const MIN_UCI_ELO = 1320;
export const MAX_UCI_ELO = 3190;
export const MIN_ELO = 400;

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** Starting values; to be calibrated with bot-vs-bot games. */
export function weakPlayParams(elo: number) {
  const t = Math.min(1, Math.max(0, (elo - MIN_ELO) / (MIN_UCI_ELO - MIN_ELO)));
  return {
    depth: Math.round(lerp(1, 8, t)),
    multiPv: 6,
    temperatureCp: lerp(250, 40, t),
    blunderRate: lerp(0.15, 0.02, t),
  };
}

export function pickWeakMove(
  lines: readonly AnalysisLine[],
  elo: number,
  random: () => number = Math.random,
): string | null {
  const candidates = lines.filter((l) => l.pv[0]);
  if (candidates.length === 0) return null;
  const { temperatureCp, blunderRate } = weakPlayParams(elo);

  if (candidates.length > 2 && random() < blunderRate) {
    const worst = candidates.slice(Math.ceil(candidates.length / 2));
    return worst[Math.floor(random() * worst.length)]?.pv[0] ?? null;
  }

  const best = Math.max(...candidates.map((l) => scoreToCp(l.score)));
  const weights = candidates.map((l) => Math.exp((scoreToCp(l.score) - best) / temperatureCp));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random() * total;
  for (const [i, line] of candidates.entries()) {
    roll -= weights[i] ?? 0;
    if (roll <= 0) return line.pv[0] ?? null;
  }
  return candidates.at(-1)?.pv[0] ?? null;
}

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
