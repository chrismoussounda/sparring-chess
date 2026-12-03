import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { routineAnswers } from './thinking.js';

const after = (...sans: string[]) => {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess;
};

describe('routineAnswers', () => {
  it('sees what the last move attacks', () => {
    const before = after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4');
    const fen = before.fen();
    const chess = new Chess(fen);
    const move = chess.move('Nxe5');
    const answers = routineAnswers(chess.fen(), { fen, uci: move.lan });
    expect(answers.change).toEqual(expect.arrayContaining(['f7']));
    expect(answers.forcing.mine).toContain('Qg5');
  });

  it('lists the opponent forcing moves as if it were their turn', () => {
    const chess = after('e4', 'e5', 'Qh5');
    const answers = routineAnswers(chess.fen());
    expect(answers.forcing.theirs).toEqual(expect.arrayContaining(['Qxe5+', 'Qxf7+']));
  });

  it('finds loose pieces and the least active one', () => {
    const answers = routineAnswers('4k3/8/8/8/8/8/5PPP/1n2K1NR w K - 0 1');
    expect(answers.loose).toEqual(['h1']);
    expect(answers.pieces.sort()).toEqual(['g1', 'h1']);
    expect(answers.worst).toEqual(['h1']);
    const black = routineAnswers('4k3/8/2n5/8/8/8/8/4K3 b - - 0 1');
    expect(black.loose).toEqual(['c6']);
  });
});
