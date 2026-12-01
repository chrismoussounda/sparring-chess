import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PieceType } from '../board.js';
import { cook, isIdeaMotif, motifChecks, MOTIFS, type Motif } from './cook.js';
import { playerLine, puzzleLine } from './line.js';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** The unit cases of lichess-puzzler's tagger/test.py, for the checks they cover. */
const cases = JSON.parse(fixture('puzzler-cases.json')) as [
  string,
  boolean,
  string,
  string,
  string,
  string?,
][];

const PIECE: Record<string, PieceType> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
};

describe('the puzzler test cases', () => {
  it.each(cases)('%s is %s for %s', (check, expected, _id, fen, moves, piece) => {
    const fn = motifChecks[check];
    expect(fn, check).toBeDefined();
    const line = puzzleLine(fen, moves.split(' '), 999999998);
    expect(Boolean(fn!(line, piece ? PIECE[piece] : undefined))).toBe(expected);
  });
});

/** Themes cook.py still computes; Lichess's older tags for the rest come from other tools. */
const SCORED = MOTIFS.filter(
  (m): m is Motif => !['crushing', 'advantage', 'equality', 'overloading'].includes(m),
);
/** Lower bound on agreement with the official tags, per theme: recall and precision. */
const MIN_AGREEMENT = 0.95;

describe('agreement with the Lichess puzzle themes', () => {
  const puzzles = fixture('lichess-puzzles.csv')
    .split('\n')
    .filter((row) => row && !row.startsWith('#'))
    .map((row) => {
      const [id, fen, moves, themes] = row.split(',');
      return { id: id!, fen: fen!, moves: moves!.split(' '), themes: new Set(themes!.split(' ')) };
    });
  const stats = new Map<Motif, { tp: number; fp: number; fn: number }>();
  for (const puzzle of puzzles) {
    const tags = new Set(cook(puzzleLine(puzzle.fen, puzzle.moves)));
    for (const motif of SCORED) {
      const s = stats.get(motif) ?? { tp: 0, fp: 0, fn: 0 };
      const official = puzzle.themes.has(motif);
      if (tags.has(motif) && official) s.tp++;
      else if (tags.has(motif)) s.fp++;
      else if (official) s.fn++;
      stats.set(motif, s);
    }
  }

  it.each(SCORED.filter((m) => (stats.get(m)?.tp ?? 0) + (stats.get(m)?.fn ?? 0) >= 5))(
    '%s',
    (motif) => {
      const { tp, fp, fn } = stats.get(motif)!;
      expect(tp / (tp + fn), `recall ${tp}/${tp + fn}`).toBeGreaterThanOrEqual(MIN_AGREEMENT);
      expect(tp / (tp + fp), `precision ${tp}/${tp + fp}`).toBeGreaterThanOrEqual(MIN_AGREEMENT);
    },
  );
});

describe('lines played by the side to move', () => {
  it('tags a knight fork in an engine line', () => {
    const tags = cook(playerLine('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7', 'e8e7', 'c7a8']));
    expect(tags).toContain('fork');
  });

  it('tags a back-rank mate', () => {
    const tags = cook(playerLine('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8']));
    expect(tags).toEqual(expect.arrayContaining(['mateIn1', 'mate', 'backRankMate', 'oneMove']));
  });
});

describe('isIdeaMotif', () => {
  it('keeps tactics and named mates, not how the line ends', () => {
    expect(['fork', 'backRankMate', 'clearance'].every(isIdeaMotif)).toBe(true);
    expect(
      ['mate', 'mateIn1', 'mateIn3', 'oneMove', 'crushing', 'rookEndgame'].some(isIdeaMotif),
    ).toBe(false);
  });
});
