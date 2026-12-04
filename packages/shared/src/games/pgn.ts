import { Chess, DEFAULT_POSITION } from 'chess.js';

export interface ParsedPgn {
  headers: Record<string, string>;
  startFen: string;
  moves: string[];
  clocksMs: (number | null)[];
}

const CLOCK = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g;

export function parsePgn(pgn: string): ParsedPgn | null {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch {
    return null;
  }
  const headers = chess.getHeaders();
  const moves = chess.history({ verbose: true }).map((m) => m.lan);
  if (moves.length === 0) return null;
  const movetext = pgn.replace(/^\s*\[\w+\s+"[^"]*"\]\s*$/gm, '');
  const clocks = [...movetext.matchAll(CLOCK)].map(([, h, m, s]) =>
    Math.round((Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000),
  );
  return {
    headers,
    startFen: headers.FEN ?? DEFAULT_POSITION,
    moves,
    clocksMs: clocks.length === moves.length ? clocks : moves.map(() => null),
  };
}

/** A pasted file can hold several games; each starts with its tag pairs. */
export function splitPgn(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n(?=\[)/)
    .map((g) => g.trim())
    .filter((g) => /\d\.\s*\S/.test(g));
}

/** Lichess's speed buckets, by base time + 40 × increment. */
