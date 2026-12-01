import type { GameDetail } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { fenAt, moveNumber, reviewOf, sanOf, scoreAt } from './review.js';

const note = { position: 'won', cause: 'eval', motif: null, pawns: 2 } as const;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const game = {
  pgn: '[White "a"]\n[Black "b"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n',
  moves: [
    { ply: 1, classification: 'inaccuracy', evalCp: 20, mate: null },
    { ply: 3, classification: 'blunder', evalCp: null, mate: -1 },
    { ply: 4, classification: 'best', evalCp: null, mate: 1, note },
  ],
} as unknown as GameDetail;

describe('reviewOf', () => {
  it('replays the PGN and grades moves by ply', () => {
    const review = reviewOf(game)!;
    expect(review.moves.map((m) => m.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(review.grades).toEqual({ 1: 'inaccuracy', 3: 'blunder', 4: 'best' });
    expect(review.notes).toEqual({ 4: note });
    expect(fenAt(review, 0)).toBe(START);
    expect(fenAt(review, 4)).toBe(review.moves[3]!.fenAfter);
  });

  it('gives the score of the position before the next move', () => {
    expect(scoreAt(game, 0)).toEqual({ cp: 20 });
    expect(scoreAt(game, 2)).toEqual({ mate: -1 });
    expect(scoreAt(game, 1)).toBeNull();
  });

  it('numbers moves and writes them in SAN', () => {
    expect(moveNumber(1)).toBe('1.');
    expect(moveNumber(18)).toBe('9...');
    expect(sanOf(START, 'g1f3')).toBe('Nf3');
  });
});
