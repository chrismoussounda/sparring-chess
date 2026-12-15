import type { AnalysisLine } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { browserEngine } from './worker.js';

export interface PositionAnalysis {
  fen: string;
  lines: AnalysisLine[];
  done: boolean;
}

const DEPTH = 16;
const MULTI_PV = 2;

/** Analyses `fen` in the browser engine while it is not null, one line per move of `only` when given; stale results are dropped. */
export function useAnalysis(fen: string | null, only?: readonly string[]): PositionAnalysis | null {
  const moves = only?.join(' ') ?? '';
  const key = `${fen}|${moves}`;
  const [result, setResult] = useState<(PositionAnalysis & { key: string }) | null>(null);

  useEffect(() => {
    if (!fen) return;
    let active = true;
    const engine = browserEngine();
    const searchMoves = moves ? moves.split(' ') : [];
    const options = {
      limit: { depth: DEPTH },
      multiPv: searchMoves.length || MULTI_PV,
      searchMoves,
    };
    const key = `${fen}|${moves}`;
    void engine
      .analyse(fen, options, (lines) => {
        if (active) setResult({ key, fen, lines, done: false });
      })
      .then((analysis) => {
        if (active && analysis) setResult({ key, fen, lines: analysis.lines, done: true });
      });
    return () => {
      active = false;
      engine.stop();
    };
  }, [fen, moves]);

  return result && result.key === key ? result : null;
}
