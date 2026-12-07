import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { VISION_GAME_IDS, visionScoreSchema } from './games.js';
import { createRandom } from './random.js';
import { attackedPieces, captureFen, checkingMoves, visionRound } from './rounds.js';
import { fewestMoves, placement, riderMoves, squareColour, SQUARES } from './squares.js';

const sorted = (items: readonly string[]) => [...items].sort();

describe('createRandom', () => {
  it('gives the same numbers for the same seed', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    const draws = Array.from({ length: 5 }, () => a.next());
    expect(draws).toEqual(Array.from({ length: 5 }, () => b.next()));
    expect(draws.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(sorted(createRandom(3).shuffle(['a', 'b', 'c']))).toEqual(['a', 'b', 'c']);
  });
});

describe('squares', () => {
  it('lists the 64 squares and their colours', () => {
    expect(SQUARES).toHaveLength(64);
    expect(new Set(SQUARES).size).toBe(64);
    expect(squareColour('a1')).toBe('dark');
    expect(squareColour('h1')).toBe('light');
    expect(squareColour('d1')).toBe('light');
    expect(squareColour('e4')).toBe('light');
    expect(squareColour('d4')).toBe('dark');
    expect(squareColour('h8')).toBe('dark');
  });

  it('moves a lone piece, stopping on the first blocker', () => {
    expect(sorted(riderMoves('n', 'a1', new Set()))).toEqual(['b3', 'c2']);
    expect(riderMoves('n', 'e4', new Set())).toHaveLength(8);
    expect(sorted(riderMoves('r', 'a1', new Set(['a3', 'c1'])))).toEqual(['a2', 'a3', 'b1', 'c1']);
    expect(sorted(riderMoves('b', 'c1', new Set(['e3'])))).toEqual(['a3', 'b2', 'd2', 'e3']);
  });

  it('finds the fewest moves to take every target', () => {
    expect(fewestMoves('n', 'a1', ['b3'])).toBe(1);
    expect(fewestMoves('n', 'a1', ['h8'])).toBe(6);
    expect(fewestMoves('r', 'a1', ['a5', 'h5'])).toBe(2);
    // The pawn on a3 blocks the file: the rook goes round or takes it first.
    expect(fewestMoves('r', 'a1', ['a3', 'a6'])).toBe(2);
    expect(fewestMoves('b', 'c1', ['c3'])).toBe(2);
    expect(fewestMoves('b', 'c1', ['c2'])).toBeNull();
  });

  it('writes a FEN placement', () => {
    expect(
      placement(
        new Map([
          ['a1', 'N'],
          ['h8', 'p'],
        ]),
      ),
    ).toBe('7p/8/8/8/8/8/8/N7');
    expect(captureFen('r', 'd4', ['d6'])).toBe('8/8/3p4/8/3R4/8/8/8 w - - 0 1');
  });
});

describe('position answers', () => {
  it('lists checking moves once per from and to', () => {
    const chess = new Chess('4k3/8/8/8/8/8/1P6/R3K3 w - - 0 1');
    expect(checkingMoves(chess)).toEqual(['a1a8']);
    const promote = new Chess('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
    expect(checkingMoves(promote)).toEqual(['b7b8']);
  });

  it("lists the side to move's attacked pieces", () => {
    const chess = new Chess('4k3/8/8/3p4/8/4N3/8/4K3 w - - 0 1');
    expect(attackedPieces(chess)).toEqual([]);
    const hit = new Chess('4k3/8/8/3p4/2N1B3/8/8/4K3 w - - 0 1');
    expect(attackedPieces(hit)).toEqual(['c4', 'e4']);
  });
});

describe('visionRound', () => {
  it('makes valid rounds for every game, the same for the same seed', () => {
    for (const game of VISION_GAME_IDS) {
      const a = createRandom(11);
      const b = createRandom(11);
      for (let i = 0; i < 6; i++) {
        const round = visionRound(game, a, i);
        expect(visionRound(game, b, i)).toEqual(round);
        switch (round.kind) {
          case 'find':
          case 'colour':
            expect(SQUARES).toContain(round.square);
            break;
          case 'name':
            expect(round.choices).toHaveLength(4);
            expect(new Set(round.choices).size).toBe(4);
            expect(round.choices).toContain(round.square);
            break;
          case 'route':
            expect(round.fewest).toBeGreaterThanOrEqual(2);
            expect(fewestMoves('n', round.from, [round.to])).toBe(round.fewest);
            break;
          case 'capture':
            expect(round.pawns.length).toBeGreaterThanOrEqual(3);
            expect(round.pawns.some((p) => p[1] === '1' || p[1] === '8')).toBe(false);
            expect(fewestMoves(round.piece, round.from, round.pawns)).toBe(round.fewest);
            break;
          case 'checks': {
            const chess = new Chess(round.fen);
            expect(chess.inCheck()).toBe(false);
            expect(round.answers.length).toBeGreaterThan(0);
            expect(sorted(checkingMoves(chess))).toEqual(sorted(round.answers));
            break;
          }
          case 'attacked': {
            const chess = new Chess(round.fen);
            expect(round.answers.length).toBeGreaterThan(0);
            expect(attackedPieces(chess)).toEqual(round.answers);
            break;
          }
        }
      }
    }
  });

  it('cycles the capture piece and adds pawns as the run goes on', () => {
    const random = createRandom(5);
    const rounds = Array.from({ length: 6 }, (_, i) => visionRound('capture-pawns', random, i));
    expect(rounds.map((r) => (r.kind === 'capture' ? r.piece : null))).toEqual([
      'n',
      'b',
      'r',
      'n',
      'b',
      'r',
    ]);
    expect(rounds.map((r) => (r.kind === 'capture' ? r.pawns.length : 0))).toEqual([
      3, 3, 3, 4, 4, 4,
    ]);
  });
});

describe('visionScoreSchema', () => {
  it('takes a score and a time within bounds', () => {
    expect(visionScoreSchema.safeParse({ score: 12, ms: 30_000 }).success).toBe(true);
    expect(visionScoreSchema.safeParse({ score: -1, ms: 30_000 }).success).toBe(false);
    expect(visionScoreSchema.safeParse({ score: 1.5, ms: 30_000 }).success).toBe(false);
    expect(visionScoreSchema.safeParse({ score: 3, ms: 999_999 }).success).toBe(false);
  });
});
