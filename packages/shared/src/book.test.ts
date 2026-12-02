import { describe, expect, it } from 'vitest';
import { bookExit, bookSummary, openingFamily, type BookExit } from './book.js';
import { openingPositions } from './games/positions.js';
import { lineMoves } from './repertoire.js';

const game = openingPositions('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Be7 *');
const white = [
  ...lineMoves('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3'])!,
  ...lineMoves('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3'])!,
];

describe('bookExit', () => {
  it('finds where you left your own preparation', () => {
    const repertoire = lineMoves('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'])!;
    const exit = bookExit('white', game, repertoire)!;
    expect(exit.kind).toBe('you');
    expect(exit.ply).toBe(5);
    expect(exit.played).toEqual({ uci: 'f1c4', san: 'Bc4' });
    expect(exit.prepared).toEqual([{ uci: 'f1b5', san: 'Bb5' }]);
    expect(exit.line).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  });

  it('finds a reply you had not prepared', () => {
    const exit = bookExit('white', game, white.slice(0, 7))!;
    expect(exit.kind).toBe('opponent');
    expect(exit.ply).toBe(6);
    expect(exit.prepared.map((m) => m.san)).toEqual(['Bc5']);
  });

  it('says where your preparation ends', () => {
    const exit = bookExit('white', game, white)!;
    expect(exit.kind).toBe('end');
    expect(exit.ply).toBe(8);
    expect(exit.played?.san).toBe('Be7');
  });

  it('reads the black side', () => {
    const black = lineMoves('black', ['e2e4', 'c7c5'])!;
    const exit = bookExit('black', game, black)!;
    expect(exit).toMatchObject({ kind: 'you', ply: 2, prepared: [{ san: 'c5' }] });
    expect(bookExit('black', game, lineMoves('black', ['d2d4', 'd7d5'])!)?.kind).toBe('opponent');
  });

  it('knows when a game stayed in the repertoire or there is none', () => {
    const short = openingPositions('1. e4 e5 2. Nf3 *');
    expect(bookExit('white', short, white)).toMatchObject({ kind: 'stayed', ply: 3, played: null });
    expect(bookExit('white', game, [])).toBeNull();
  });
});

describe('bookSummary', () => {
  const exit = (kind: BookExit['kind'], ply: number): BookExit => ({
    kind,
    ply,
    position: '',
    played: null,
    prepared: [],
    line: [],
  });

  it('averages the move where each opening leaves the repertoire', () => {
    expect(openingFamily('Italian Game: Giuoco Piano')).toBe('Italian Game');
    expect(openingFamily(null)).toBeNull();
    const summary = bookSummary([
      { color: 'white', openingName: 'Italian Game: Giuoco Piano', exit: exit('opponent', 6) },
      { color: 'white', openingName: 'Italian Game: Two Knights', exit: exit('you', 9) },
      { color: 'white', openingName: 'Italian Game', exit: exit('stayed', 40) },
      { color: 'black', openingName: 'Italian Game', exit: exit('end', 4) },
      { color: 'white', openingName: null, exit: exit('end', 4) },
    ]);
    expect(summary).toEqual([
      {
        color: 'white',
        name: 'Italian Game',
        games: 3,
        averageMove: 4,
        you: 1,
        opponent: 1,
        end: 0,
        stayed: 1,
      },
      {
        color: 'black',
        name: 'Italian Game',
        games: 1,
        averageMove: 2,
        you: 0,
        opponent: 0,
        end: 1,
        stayed: 0,
      },
    ]);
  });
});
