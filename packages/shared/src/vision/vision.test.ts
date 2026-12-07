import { Chess, type Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import fixtures from './fixtures.json' with { type: 'json' };
import references from './references.json' with { type: 'json' };
import { VISION_GAME_IDS, visionScoreSchema } from './games.js';
import { createRandom } from './random.js';
import { attackedPieces, captureFen, checkingMoves, visionRound } from './rounds.js';
import { fewestMoves, placement, riderMoves, squareColour, SQUARES } from './squares.js';

// Every expected answer below comes from fixtures.json (Lichess puzzles, Stockfish; see
// scripts/vision-fixtures.ts) or references.json (FIDE Laws, Chess Programming Wiki).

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
  it('colours the squares as FIDE Laws article 2.1 says', () => {
    const { article2_1, appendixC5, appendixC6 } = references.fide;
    // C.5 lists the files left to right for White, C.6 the ranks bottom to top.
    const files = appendixC5.match(/\b[a-h]\b/g)!;
    const ranks = appendixC6.match(/\b[1-8]\b/g)!;
    expect(article2_1).toContain('near corner square to the right of the player is white');
    const nearRight = files.at(-1)! + ranks[0]!;
    // "Alternately light and dark": a square shares its colour with the corner when its
    // file and rank distances from it add up to an even number.
    const parity = (s: string) => files.indexOf(s[0]!) + ranks.indexOf(s[1]!);
    expect(SQUARES).toHaveLength(64);
    expect(new Set(SQUARES).size).toBe(64);
    for (const square of SQUARES)
      expect(squareColour(square), square).toBe(
        (parity(square) - parity(nearRight)) % 2 === 0 ? 'light' : 'dark',
      );
  });

  it('moves a bishop or a rook as Stockfish does', () => {
    for (const { piece, from, blockers, moves, fen } of fixtures.riderMoves)
      expect(sorted(riderMoves(piece as 'b' | 'r', from, new Set(blockers))), fen).toEqual(
        sorted(moves),
      );
  });

  it('gives the knight distances of the Chess Programming Wiki', () => {
    const { ndis, corner } = references.knightDistance;
    const index = (s: string) => 'abcdefgh'.indexOf(s[0]!) + 8 * (Number(s[1]) - 1);
    for (const a of SQUARES)
      for (const b of SQUARES) {
        const files = Math.abs((index(a) & 7) - (index(b) & 7));
        const ranks = Math.abs((index(a) >> 3) - (index(b) >> 3));
        const c = 8 * ranks + files;
        const distance = ndis[c]! + (c === 9 ? 2 * (corner[index(a)]! ^ corner[index(b)]!) : 0);
        expect(fewestMoves('n', a, [b]), `${a}-${b}`).toBe(distance);
      }
  });

  it('finds the fewest moves to take every pawn, as a search over Stockfish moves does', () => {
    for (const { piece, from, pawns, fewest, fen } of fixtures.capture)
      expect(fewestMoves(piece as 'n' | 'b' | 'r', from, pawns), fen).toBe(fewest);
  });

  it('writes the placement of a Lichess FEN', () => {
    for (const { fen } of fixtures.positions) {
      const pieces = new Map<string, string>();
      for (const row of new Chess(fen).board())
        for (const piece of row)
          if (piece)
            pieces.set(piece.square, piece.color === 'w' ? piece.type.toUpperCase() : piece.type);
      expect(placement(pieces)).toBe(fen.split(' ')[0]);
    }
  });

  it('writes the capture position without the kings', () => {
    for (const { piece, from, pawns, fen } of fixtures.capture) {
      const chess = new Chess(fen);
      for (const row of chess.board())
        for (const p of row) if (p?.type === 'k') chess.remove(p.square as Square);
      expect(captureFen(piece as 'n' | 'b' | 'r', from, pawns).split(' ')[0]).toBe(
        chess.fen().split(' ')[0],
      );
    }
  });
});

describe('position answers', () => {
  it('lists the checking moves Stockfish finds in Lichess puzzle positions', () => {
    for (const { puzzle, fen, checks } of fixtures.positions)
      expect(sorted(checkingMoves(new Chess(fen))), puzzle).toEqual(sorted(checks));
  });

  it('lists the pieces Stockfish says the opponent can take', () => {
    for (const { puzzle, fen, attacked } of fixtures.positions)
      expect(sorted(attackedPieces(new Chess(fen))), puzzle).toEqual(sorted(attacked));
  });
});

describe('visionRound', () => {
  it('makes the same rounds for the same seed', () => {
    for (const game of VISION_GAME_IDS) {
      const a = createRandom(11);
      const b = createRandom(11);
      for (let i = 0; i < 6; i++) expect(visionRound(game, b, i)).toEqual(visionRound(game, a, i));
    }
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
