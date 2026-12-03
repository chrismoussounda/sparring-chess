import type { LichessPuzzleRow, LichessPuzzleStore } from '@sparring/db';
import { USER_AGENT, type Fetch } from '@sparring/import';
import type { Logger } from 'pino';
import { textLines, zstdDecompress } from './zstd.js';

export const LICHESS_PUZZLES_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
/** Popularity runs from -100 to 100: the share of upvotes among the players who voted. */
export const MIN_POPULARITY = 80;
/** Fewer plays leave the rating and the popularity unsettled. */
export const MIN_PLAYS = 500;
const BATCH = 1000;

const COLUMNS = [
  'PuzzleId',
  'FEN',
  'Moves',
  'Rating',
  'RatingDeviation',
  'Popularity',
  'NbPlays',
  'Themes',
  'OpeningTags',
] as const;
type Column = (typeof COLUMNS)[number];
export type PuzzleColumns = Record<Column, number>;

/** Lichess has added columns before: find each by name. */
export function puzzleColumns(header: string): PuzzleColumns {
  const names = header.trim().split(',');
  const columns = {} as PuzzleColumns;
  for (const column of COLUMNS) {
    const i = names.indexOf(column);
    if (i < 0) throw new Error(`the puzzle CSV has no ${column} column`);
    columns[column] = i;
  }
  return columns;
}

/** The puzzle on this CSV line when it is well liked; no field of the dump is ever quoted. */
export function parsePuzzle(
  line: string,
  columns: PuzzleColumns,
  importedAt: Date,
): LichessPuzzleRow | null {
  const fields = line.split(',');
  const field = (column: Column) => fields[columns[column]] ?? '';
  const popularity = Number(field('Popularity'));
  const plays = Number(field('NbPlays'));
  if (!(popularity >= MIN_POPULARITY && plays >= MIN_PLAYS)) return null;
  const moves = words(field('Moves'));
  const rating = Number(field('Rating'));
  if (!field('PuzzleId') || !field('FEN') || moves.length < 2 || !Number.isInteger(rating)) {
    return null;
  }
  return {
    id: field('PuzzleId'),
    fen: field('FEN'),
    moves,
    rating,
    ratingDeviation: Number(field('RatingDeviation')) || 0,
    popularity,
    plays,
    themes: words(field('Themes')),
    openingTags: words(field('OpeningTags')),
    importedAt,
  };
}

const words = (text: string) => text.split(' ').filter(Boolean);

export interface PuzzleImportDeps {
  store: LichessPuzzleStore;
  fetch: Fetch;
  log: Logger;
  url?: string;
  /** Stops after this many kept puzzles: a quick sample for development. */
  limit?: number;
  now?: () => Date;
}

export interface PuzzleImportResult {
  read: number;
  kept: number;
  removed: number;
}

export async function importLichessPuzzles({
  store,
  fetch,
  log,
  url = LICHESS_PUZZLES_URL,
  limit = Infinity,
  now = () => new Date(),
}: PuzzleImportDeps): Promise<PuzzleImportResult> {
  const importedAt = now();
  const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!response.ok || !response.body) {
    throw new Error(`the puzzle database answered ${response.status}`);
  }
  let columns: PuzzleColumns | null = null;
  let batch: LichessPuzzleRow[] = [];
  let read = 0;
  let kept = 0;
  const body = response.body;
  try {
    for await (const line of textLines(zstdDecompress(body))) {
      if (!columns) {
        columns = puzzleColumns(line);
        continue;
      }
      if (!line) continue;
      read++;
      const puzzle = parsePuzzle(line, columns, importedAt);
      if (!puzzle) continue;
      batch.push(puzzle);
      kept++;
      if (batch.length >= BATCH) {
        await store.save(batch);
        batch = [];
        if (kept % 100_000 === 0) log.info({ read, kept }, 'importing Lichess puzzles');
      }
      if (kept >= limit) break;
    }
    await store.save(batch);
  } finally {
    await body.cancel().catch(() => {});
  }
  // A partial import did not see every puzzle, so it must not remove the rest.
  const removed = kept < limit ? await store.removeOlderThan(importedAt) : 0;
  log.info({ read, kept, removed }, 'Lichess puzzles imported');
  return { read, kept, removed };
}
