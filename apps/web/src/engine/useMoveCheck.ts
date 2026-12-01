import { winPercent } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { browserEngine } from './worker.js';
import type { BrowserEngine } from './browserEngine.js';

const DEPTH = 16;

export interface MoveCheck {
  after: string;
  /** Win chances in percent of the side that moved: with its best move, and with the move played. */
  best: number;
  played: number;
}

// No line means the game is over: a mate is handled before any check, so it is a draw.
async function winToMove(engine: BrowserEngine, fen: string) {
  const analysis = await engine.analyse(fen, { limit: { depth: DEPTH }, multiPv: 1 });
  if (!analysis) return null;
  const top = analysis.lines[0];
  return top ? winPercent(top.score) : 50;
}

const baselines = new Map<string, number>();

/**
 * Judges a move with the browser engine on both sides of it, because its lite network scores
 * positions apart from the server's engine. `before` alone is analysed ahead, while the player
 * thinks, so the check after the move only waits for one search.
 */
export function useMoveCheck(before: string | null, after: string | null): MoveCheck | null {
  const [result, setResult] = useState<MoveCheck | null>(null);

  useEffect(() => {
    if (!before) return;
    let active = true;
    const engine = browserEngine();
    void (async () => {
      const best = baselines.get(before) ?? (await winToMove(engine, before));
      if (!active || best === null) return;
      baselines.set(before, best);
      if (!after) return;
      const reply = await winToMove(engine, after);
      if (active && reply !== null) setResult({ after, best, played: 100 - reply });
    })();
    return () => {
      active = false;
      engine.stop();
    };
  }, [before, after]);

  return result && result.after === after ? result : null;
}
