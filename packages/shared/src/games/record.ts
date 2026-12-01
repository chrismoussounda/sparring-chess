import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { Side } from '../chess/game.js';

export const GAME_SOURCES = ['app', 'chesscom', 'lichess', 'pgn'] as const;
export type GameSource = (typeof GAME_SOURCES)[number];

export const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'classical', 'daily'] as const;
export type TimeClass = (typeof TIME_CLASSES)[number];

export interface GameRecord {
  source: GameSource;
  externalId: string;
  pgn: string;
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: '1-0' | '0-1' | '1/2-1/2';
  timeControl: string | null;
  timeClass: TimeClass | null;
  playedAt: Date;
  openingEco: string | null;
  openingName: string | null;
  myColor: Side;
  startFen: string;
  moves: string[];
  /** Clock left after each move, when the PGN has `[%clk]` on every move. */
  clocksMs: (number | null)[];
}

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
export function timeClassOf(timeControl: string | null | undefined): TimeClass | null {
  if (!timeControl || timeControl === '-') return null;
  if (timeControl.includes('/')) return 'daily';
  const [base, inc = '0'] = timeControl.split('+');
  const seconds = Number(base) + 40 * Number(inc);
  if (!Number.isFinite(seconds)) return null;
  if (seconds < 180) return 'bullet';
  if (seconds < 480) return 'blitz';
  if (seconds < 1500) return 'rapid';
  return 'classical';
}

export function pgnResult(value: string | undefined): GameRecord['result'] | null {
  return value === '1-0' || value === '0-1' || value === '1/2-1/2' ? value : null;
}

export function ratingOf(value: string | number | undefined | null): number | null {
  const n = Number(value);
  return value !== undefined && value !== null && value !== '' && Number.isInteger(n) && n > 0
    ? n
    : null;
}

export function utcDate(date: string | undefined, time: string | undefined): Date | null {
  const d = date?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!d) return null;
  const t = time?.match(/^(\d{2}):(\d{2}):(\d{2})$/);
  return new Date(
    Date.UTC(
      Number(d[1]),
      Number(d[2]) - 1,
      Number(d[3]),
      Number(t?.[1] ?? 0),
      Number(t?.[2] ?? 0),
      Number(t?.[3] ?? 0),
    ),
  );
}

export function colorOf(white: string, black: string, username: string): Side | null {
  const name = username.toLowerCase();
  if (white.toLowerCase() === name) return 'white';
  if (black.toLowerCase() === name) return 'black';
  return null;
}
