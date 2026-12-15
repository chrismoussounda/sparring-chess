export type Score = { cp: number } | { mate: number };

export interface AnalysisLine {
  multipv: number;
  depth: number;
  score: Score;
  pv: string[];
}

export interface Analysis {
  bestMove: string | null;
  lines: AnalysisLine[];
}

export type SearchLimit = { depth: number } | { movetimeMs: number } | { nodes: number };

export interface SearchOptions {
  limit: SearchLimit;
  multiPv?: number;
  /** Only these moves (UCI) are searched at the root. */
  searchMoves?: readonly string[];
}
