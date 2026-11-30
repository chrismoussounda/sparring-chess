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

/** Analyses `fen` in the browser engine while it is not null; stale results are dropped. */
export function useAnalysis(fen: string | null): PositionAnalysis | null {
  const [result, setResult] = useState<PositionAnalysis | null>(null);

  useEffect(() => {
    if (!fen) return;
    let active = true;
    const engine = browserEngine();
    void engine
      .analyse(fen, { limit: { depth: DEPTH }, multiPv: MULTI_PV }, (lines) => {
        if (active) setResult({ fen, lines, done: false });
      })
      .then((analysis) => {
        if (active && analysis) setResult({ fen, lines: analysis.lines, done: true });
      });
    return () => {
      active = false;
      engine.stop();
    };
  }, [fen]);

  return result && result.fen === fen ? result : null;
}
