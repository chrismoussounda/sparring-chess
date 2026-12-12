import { describe, expect, it } from 'vitest';
import type { CardMove } from './drill.js';
import { pgnMoves, unreachableMoves } from './repertoire.js';
import { reviewCard, type SrsGrade } from './srs.js';
import {
  BEGINNER_STARTERS,
  STARTER_REPERTOIRES,
  starterById,
  starterDepth,
  starterGrowth,
  starterMoves,
  starterRequestSchema,
} from './starters.js';

const sanTokens = (pgn: string) =>
  pgn
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/[()*]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

describe('STARTER_REPERTOIRES', () => {
  it.each(STARTER_REPERTOIRES)('$id has only legal moves, each once', ({ color, pgn }) => {
    expect(pgnMoves(color, pgn)).toHaveLength(sanTokens(pgn).length);
  });

  it.each(STARTER_REPERTOIRES)('$id plays one move per own position', ({ color, pgn }) => {
    const own = pgnMoves(color, pgn).filter((move) => move.own);
    expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
  });

  it('lets the Black starters share one repertoire', () => {
    const black = STARTER_REPERTOIRES.filter((s) => s.color === 'black' && s.id !== 'open-game');
    const moves = black.flatMap((s) => pgnMoves('black', s.pgn));
    const own = moves.filter((move) => move.own);
    expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
    expect(unreachableMoves(moves)).toEqual([]);
  });
});

const NOW = new Date('2026-12-07T10:00:00Z');
const italian = starterById('italian')!;

const withCards = (depth: 4 | 8 | 12, grade: SrsGrade | null): CardMove[] =>
  starterMoves(italian, depth).map((move) => ({
    ...move,
    card: move.own && grade ? reviewCard(null, grade, NOW) : null,
  }));

describe('beginner starters', () => {
  it('names starters that exist, in their colour', () => {
    for (const [color, ids] of Object.entries(BEGINNER_STARTERS)) {
      for (const id of ids) expect(starterById(id)?.color).toBe(color);
    }
  });

  it('lets the beginner Black starters share one repertoire', () => {
    const moves = BEGINNER_STARTERS.black.flatMap((id) => starterMoves(starterById(id)!, 12));
    const own = moves.filter((move) => move.own);
    expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
  });

  it('cuts a starter at the given plies, keeping every variation', () => {
    const moves = starterMoves(italian, 4);
    expect(moves.map((m) => m.san)).toContain('Nc6');
    expect(moves.map((m) => m.san)).toContain('c3');
    expect(moves.map((m) => m.san)).not.toContain('Bc4');
    expect(starterMoves(italian, 8).length).toBeGreaterThan(moves.length);
  });

  it('reads the depth from the moves present', () => {
    expect(starterDepth(italian, [])).toBeNull();
    expect(starterDepth(italian, starterMoves(italian, 4))).toBe(4);
    expect(starterDepth(italian, starterMoves(italian, 8))).toBe(8);
    expect(starterDepth(italian, pgnMoves('white', italian.pgn))).toBe(12);
    expect(starterDepth(italian, starterMoves(italian, 4).slice(1))).toBeNull();
  });

  it('grows once every own move passed its last drill', () => {
    expect(starterGrowth(italian, withCards(4, null))).toBeNull();
    expect(starterGrowth(italian, withCards(4, 'good'))).toBe(8);
    expect(starterGrowth(italian, withCards(4, 'hard'))).toBe(8);
    expect(starterGrowth(italian, withCards(8, 'good'))).toBe(12);
    expect(starterGrowth(italian, withCards(12, 'good'))).toBeNull();
  });

  it('waits while one move was missed last time', () => {
    const moves = withCards(4, 'good');
    const own = moves.findIndex((move) => move.own);
    moves[own] = { ...moves[own]!, card: reviewCard(moves[own]!.card, 'again', NOW) };
    expect(starterGrowth(italian, moves)).toBeNull();
  });

  it('counts a fixed move through its fix and does not wait for the moves cut below it', () => {
    const moves = withCards(4, null);
    const habit = moves.filter((move) => move.own)[1]!;
    const fix = { uci: 'a2a3', san: 'a3' };
    const fixed = (card: CardMove['card']): CardMove[] => {
      const at = moves.indexOf(habit);
      return [...moves.slice(0, at), { ...habit, ...fix, card, habit }];
    };
    const passedBefore = moves.map((move, i) =>
      i < moves.indexOf(habit) && move.own
        ? { ...move, card: reviewCard(null, 'good', NOW) }
        : move,
    );
    const drilled = (card: CardMove['card']) =>
      fixed(card).map((move, i) => (i < moves.indexOf(habit) ? passedBefore[i]! : move));
    expect(starterGrowth(italian, passedBefore, drilled(null))).toBeNull();
    expect(starterGrowth(italian, passedBefore, drilled(reviewCard(null, 'good', NOW)))).toBe(8);
  });

  it('accepts only known starters and steps', () => {
    expect(starterRequestSchema.safeParse({ key: 'italian', depth: 4 }).success).toBe(true);
    expect(starterRequestSchema.safeParse({ key: 'italian', depth: 6 }).success).toBe(false);
    expect(starterRequestSchema.safeParse({ key: 'nope', depth: 4 }).success).toBe(false);
  });
});
