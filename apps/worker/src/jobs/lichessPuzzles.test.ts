import type { LichessPuzzleRow, LichessPuzzleStore } from '@sparring/db';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { zstdCompressSync } from 'node:zlib';
import {
  importLichessPuzzles,
  parsePuzzle,
  puzzleColumns,
  type PuzzleColumns,
} from './lichessPuzzles.js';

const HEADER =
  'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate';
const FEN = 'q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17';
const line = (id: string, popularity: number, plays: number, opening = '') =>
  `${id},${FEN},e8d7 a2e6 d7d8 f7f8,1760,80,${popularity},${plays},mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,${opening},`;
const log = pino({ level: 'silent' });
const at = new Date('2026-12-03T00:00:00Z');

function memoryStore(existing: LichessPuzzleRow[] = []) {
  const rows = new Map(existing.map((row) => [row.id, row]));
  const store: LichessPuzzleStore = {
    save: async (batch) => {
      for (const row of batch) rows.set(row.id, row);
    },
    removeOlderThan: async (date) => {
      let removed = 0;
      for (const [id, row] of rows) {
        if (row.importedAt < date) {
          rows.delete(id);
          removed++;
        }
      }
      return removed;
    },
    count: async () => rows.size,
  };
  return { store, rows };
}

const serve = (csv: string) => async () => new Response(zstdCompressSync(Buffer.from(csv)));

describe('parsePuzzle', () => {
  const columns: PuzzleColumns = puzzleColumns(HEADER);

  it('reads every field of a well-liked puzzle', () => {
    expect(
      parsePuzzle(line('00sHx', 83, 720, 'Italian_Game Italian_Game_Classical'), columns, at),
    ).toEqual({
      id: '00sHx',
      fen: FEN,
      moves: ['e8d7', 'a2e6', 'd7d8', 'f7f8'],
      rating: 1760,
      ratingDeviation: 80,
      popularity: 83,
      plays: 720,
      themes: ['mate', 'mateIn2', 'middlegame', 'short'],
      openingTags: ['Italian_Game', 'Italian_Game_Classical'],
      importedAt: at,
    });
  });

  it('skips puzzles too few players liked or played', () => {
    expect(parsePuzzle(line('a', 79, 5000), columns, at)).toBeNull();
    expect(parsePuzzle(line('b', 100, 499), columns, at)).toBeNull();
    expect(parsePuzzle(line('c', 80, 500), columns, at)).not.toBeNull();
  });

  it('finds the columns by name', () => {
    expect(() => puzzleColumns('PuzzleId,FEN,Moves')).toThrow(/Rating/);
  });
});

describe('importLichessPuzzles', () => {
  it('keeps the well-liked puzzles and drops the ones the dump no longer has', async () => {
    const stale = { ...parsePuzzle(line('old', 90, 900), puzzleColumns(HEADER), at)! };
    stale.importedAt = new Date('2026-11-01T00:00:00Z');
    const { store, rows } = memoryStore([stale]);
    const csv = [HEADER, line('p1', 90, 900), line('p2', 10, 900), line('p3', 95, 9000), ''].join(
      '\n',
    );
    const result = await importLichessPuzzles({ store, log, fetch: serve(csv), now: () => at });
    expect(result).toEqual({ read: 3, kept: 2, removed: 1 });
    expect([...rows.keys()].sort()).toEqual(['p1', 'p3']);
  });

  it('stops at the limit and keeps the puzzles it did not reach', async () => {
    const stale = parsePuzzle(line('old', 90, 900), puzzleColumns(HEADER), new Date(0))!;
    const { store, rows } = memoryStore([stale]);
    const csv = [HEADER, line('p1', 90, 900), line('p2', 90, 900), line('p3', 90, 900)].join('\n');
    const result = await importLichessPuzzles({ store, log, fetch: serve(csv), limit: 2 });
    expect(result).toMatchObject({ kept: 2, removed: 0 });
    expect(rows.size).toBe(3);
  });

  it('keeps the old puzzles when the download fails', async () => {
    const stale = parsePuzzle(line('old', 90, 900), puzzleColumns(HEADER), new Date(0))!;
    const { store, rows } = memoryStore([stale]);
    const fetch = async () => new Response('busy', { status: 503 });
    await expect(importLichessPuzzles({ store, log, fetch })).rejects.toThrow(/503/);
    expect(rows.size).toBe(1);
  });
});
