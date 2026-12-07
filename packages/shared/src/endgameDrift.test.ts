import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { DRIFT_PLIES, endgameDrift, insideSquare } from './endgameDrift.js';
import { mateInOne, pawnRace, philidor, queenMate } from './endgameDrift.fixtures.js';
import type { EndgameLesson } from './endgames.js';
import type { TablebasePosition } from './tablebase.js';

interface Fixture {
  fen: string;
  position: TablebasePosition;
}

function after(fen: string, uci: string): string {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
}

const drift = (
  goal: EndgameLesson['goal'],
  { fen, position }: Fixture,
  uci: string,
  finish: EndgameLesson['finish'] = 'mate',
) => endgameDrift({ goal, finish }, position, uci, after(fen, uci));

describe('endgameDrift', () => {
  it('stops the queen moves that stalemate', () => {
    expect(drift('win', mateInOne, 'c1c7')).toBe('stalemate');
    expect(drift('win', mateInOne, 'c1f4')).toBe('stalemate');
  });

  it('lets mate and moves close to the fastest mate through', () => {
    expect(drift('win', mateInOne, 'c1c8')).toBeNull();
    expect(drift('win', mateInOne, 'c1a1')).toBeNull();
    expect(drift('win', mateInOne, 'b6b5')).toBeNull();
  });

  it('flags a winning move that puts mate more than DRIFT_PLIES further away', () => {
    const kc5 = mateInOne.position.moves.find((m) => m.uci === 'b6c5')!;
    expect(kc5.dtm).toBeGreaterThan(DRIFT_PLIES);
    expect(drift('win', mateInOne, 'b6c5')).toBe('slower');
  });

  it('never calls a move slower when the task does not end in mate', () => {
    for (const finish of ['promote', 'bare-king', 'hold'] as const) {
      expect(drift('win', mateInOne, 'b6c5', finish)).toBeNull();
      expect(drift('win', mateInOne, 'c1c7', finish)).toBe('stalemate');
    }
  });

  it('never calls a move slower without mate distances', () => {
    const local: Fixture = {
      fen: mateInOne.fen,
      position: {
        ...mateInOne.position,
        source: 'local',
        moves: mateInOne.position.moves.map((m) => ({ ...m, dtm: null })),
      },
    };
    expect(drift('win', local, 'b6c5')).toBeNull();
  });

  it('lets every winning move from the queen lesson start through', () => {
    for (const move of queenMate.position.moves.filter((m) => m.category === 'win')) {
      expect(drift('win', queenMate, move.uci), move.san).toBeNull();
    }
  });

  it('calls a king move that lets the lone king catch the pawn caught', () => {
    expect(drift('win', pawnRace, 'h1g2')).toBe('caught');
    expect(drift('win', pawnRace, 'h1h2')).toBe('caught');
    expect(drift('win', pawnRace, 'f5f6')).toBeNull();
  });

  it('calls any other lost result a slip', () => {
    expect(drift('draw', philidor, 'h6c6')).toBe('slip');
    expect(drift('win', queenMate, 'd1d4')).toBe('slip');
    expect(drift('draw', philidor, 'h6h1')).toBeNull();
  });

  it('lets moves the probe does not know through', () => {
    const unknown: Fixture = {
      fen: philidor.fen,
      position: {
        ...philidor.position,
        moves: philidor.position.moves.map((m) =>
          m.uci === 'h6c6' ? { ...m, category: 'unknown' as const } : m,
        ),
      },
    };
    expect(drift('draw', unknown, 'h6c6')).toBeNull();
    expect(
      drift('draw', { ...philidor, position: { ...philidor.position, moves: [] } }, 'h6c6'),
    ).toBeNull();
  });
});

describe('insideSquare', () => {
  it('sees whether the bare king reaches the square of the pawn', () => {
    expect(insideSquare(after(pawnRace.fen, 'h1g2'))).toBe(true);
    expect(insideSquare(after(pawnRace.fen, 'f5f6'))).toBe(false);
  });

  it('is false when the defender has more than a king or there is no pawn', () => {
    expect(insideSquare(after(philidor.fen, 'h6c6'))).toBe(false);
    expect(insideSquare(after(queenMate.fen, 'd1d4'))).toBe(false);
  });
});
