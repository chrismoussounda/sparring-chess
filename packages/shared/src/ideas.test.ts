import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { ideaAt, OPENING_IDEAS, OPENING_TRAPS, trapMoves } from './ideas.js';
import { positionKey, replay } from './chess/game.js';
import { OPENINGS } from './play/openings.js';
import { pgnMoves } from './repertoire.js';
import { STARTER_REPERTOIRES } from './starters.js';

const playLine = (line: string) => {
  const chess = new Chess();
  for (const san of line.split(' ')) chess.move(san);
  return chess;
};

describe('OPENING_IDEAS', () => {
  it.each(OPENING_IDEAS)(
    '$id is a position of a starter repertoire or an opening',
    ({ id, line }) => {
      const position = positionKey(playLine(line).fen());
      const inStarters = STARTER_REPERTOIRES.some((starter) =>
        pgnMoves(starter.color, starter.pgn).some((move) => move.position === position),
      );
      const inOpenings = OPENINGS.some(
        ({ moves }) => replay(new Chess().fen(), moves).chess.fen() === playLine(line).fen(),
      );
      expect(inStarters || inOpenings).toBe(true);
      expect(ideaAt(position)?.id).toBe(id);
    },
  );

  it('has unique ids and positions', () => {
    expect(new Set(OPENING_IDEAS.map((idea) => idea.id)).size).toBe(OPENING_IDEAS.length);
    const positions = OPENING_IDEAS.map((idea) => positionKey(playLine(idea.line).fen()));
    expect(new Set(positions).size).toBe(OPENING_IDEAS.length);
  });

  it('finds nothing at a position without a card', () => {
    expect(ideaAt(positionKey(new Chess().fen()))).toBeUndefined();
  });
});

describe('OPENING_TRAPS', () => {
  it.each(OPENING_TRAPS)('$id is legal and the error is the other side’s', (trap) => {
    const moves = trapMoves(trap);
    expect(moves).toHaveLength(trap.line.split(' ').length);
    const errorBySetter = (trap.errorPly % 2 === 0) === (trap.setter === 'white');
    expect(errorBySetter).toBe(false);
    const chess = playLine(trap.line.split(' ').slice(0, trap.errorPly).join(' '));
    expect(() => chess.move(trap.safe)).not.toThrow();
    expect(trap.safe).not.toBe(trap.line.split(' ')[trap.errorPly]);
  });
});
