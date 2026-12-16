import { fromEngineCp } from './score.js';
import type { AnalysisLine, Score, SearchLimit } from './types.js';

export function parseInfo(line: string): AnalysisLine | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'info') return null;

  let depth: number | undefined;
  let multipv = 1;
  let score: Score | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    switch (tokens[i]) {
      case 'depth':
        depth = Number(tokens[++i]);
        break;
      case 'multipv':
        multipv = Number(tokens[++i]);
        break;
      case 'score': {
        const kind = tokens[++i];
        const value = Number(tokens[++i]);
        if (kind === 'cp') score = { cp: fromEngineCp(value) };
        else if (kind === 'mate') score = { mate: value };
        if (tokens[i + 1] === 'lowerbound' || tokens[i + 1] === 'upperbound') return null;
        break;
      }
      case 'pv':
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
    }
  }

  if (depth === undefined || !score || pv.length === 0) return null;
  return { multipv, depth, score, pv };
}

export function parseBestMove(line: string): string | null | undefined {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== 'bestmove') return undefined;
  const move = tokens[1];
  return !move || move === '(none)' ? null : move;
}

export function goCommand(limit: SearchLimit, searchMoves: readonly string[] = []) {
  const only = searchMoves.length > 0 ? ` searchmoves ${searchMoves.join(' ')}` : '';
  if ('depth' in limit) return `go depth ${limit.depth}${only}`;
  if ('movetimeMs' in limit) return `go movetime ${limit.movetimeMs}${only}`;
  return `go nodes ${limit.nodes}${only}`;
}
