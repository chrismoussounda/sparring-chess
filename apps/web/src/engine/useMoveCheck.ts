import { winPercent } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { browserEngine } from './worker.js';
import type { BrowserEngine } from './browserEngine.js';

const DEPTH = 16;
const TIMEOUT_MS = 30_000;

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

const baselines = new Map<string, Promise<number | null>>();

// Shared, so a move made before the search ends waits for it instead of starting it again.
function baseline(engine: BrowserEngine, fen: string) {
  let search = baselines.get(fen);
  if (!search) {
    search = winToMove(engine, fen);
    baselines.set(fen, search);
    void search.then((win) => {
      if (win === null) baselines.delete(fen);
    });
  }
  return search;
}

/**
 * Judges a move with the browser engine on both sides of it, because its lite network scores
 * positions apart from the server's engine. `before` alone is analysed ahead, while the player
 * thinks, so the check after the move only waits for one search. `onUnavailable` is called when
 * the engine gives no answer in time.
 */
export function useMoveCheck(
  before: string | null,
  after: string | null,
  onUnavailable: () => void,
): MoveCheck | null {
  const [result, setResult] = useState<MoveCheck | null>(null);

  useEffect(() => {
    if (before) void baseline(browserEngine(), before);
  }, [before]);

  useEffect(() => {
    if (!before || !after) return;
    let active = true;
    let searching = false;
    const engine = browserEngine();
    const fail = () => {
      if (!active) return;
      active = false;
      onUnavailable();
    };
    const timer = setTimeout(fail, TIMEOUT_MS);
    void (async () => {
      const best = await baseline(engine, before);
      if (!active) return;
      if (best === null) return fail();
      searching = true;
      const reply = await winToMove(engine, after);
      if (!active) return;
      if (reply === null) return fail();
      clearTimeout(timer);
      setResult({ after, best, played: 100 - reply });
    })();
    return () => {
      active = false;
      clearTimeout(timer);
      if (searching) engine.stop();
    };
  }, [before, after, onUnavailable]);

  return result && result.after === after ? result : null;
}
