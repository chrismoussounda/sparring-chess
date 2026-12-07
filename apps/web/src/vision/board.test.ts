import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { EMPTY_FEN, visionBoard } from './board.js';
import { pick, startRun } from './run.js';
import { quietMove, roundOf, shortestStep, toPick } from './testRounds.js';

const pieces = (fen: string) =>
  new Chess(fen, { skipValidation: true })
    .board()
    .flat()
    .filter((p) => p !== null)
    .map((p) => `${p.color}${p.type}${p.square}`)
    .sort();

describe('visionBoard', () => {
  it('shows an empty, still board before the start', () => {
    expect(visionBoard(null, true)).toMatchObject({ fen: EMPTY_FEN, movable: undefined });
  });

  it('circles the square to name on an empty board', () => {
    const round = roundOf('name');
    const board = visionBoard(startRun(round), true);
    expect(board.fen).toBe(EMPTY_FEN);
    expect(board.shapes).toEqual([{ orig: round.square, brush: 'green' }]);
  });

  it('lets the knight move towards the circled square only while live', () => {
    const round = roundOf('route');
    const run = startRun(round);
    const live = visionBoard(run, true);
    expect(pieces(live.fen)).toEqual([`wn${round.from}`]);
    expect(live.movable).toBe('white');
    expect(live.dests.get(round.from)).toContain(shortestStep(run).to);
    expect(live.shapes).toEqual([{ orig: round.to, brush: 'green' }]);
    const still = visionBoard(run, false);
    expect(still.movable).toBeUndefined();
    expect(still.dests.size).toBe(0);
  });

  it('removes the pawns already taken', () => {
    const round = roundOf('capture');
    let run = startRun(round);
    while (run.taken.length === 0) run = pick(run, shortestStep(run));
    const board = visionBoard(run, true);
    const left = round.pawns.filter((p) => !run.taken.includes(p));
    expect(pieces(board.fen)).toEqual(
      [`w${round.piece}${run.at}`, ...left.map((p) => `bp${p}`)].sort(),
    );
  });

  it('draws found checks in green and the last miss in red, from the side to move', () => {
    const round = roundOf('checks');
    const turn = new Chess(round.fen).turn() === 'w' ? 'white' : 'black';
    const miss = quietMove(round);
    let run = pick(startRun(round), toPick(round.answers[0]!));
    run = pick(run, miss);
    const board = visionBoard(run, true);
    expect(board).toMatchObject({ fen: round.fen, orientation: turn, movable: turn });
    expect(board.shapes.map((s) => s.brush)).toEqual(['green', 'red']);
    expect(board.shapes[0]).toMatchObject({ orig: round.answers[0]!.slice(0, 2) });
  });

  it('takes no moves in attacked rounds, which are answered by tapping squares', () => {
    const round = roundOf('attacked');
    const board = visionBoard(
      pick(startRun(round), { kind: 'square', square: round.answers[0]! }),
      true,
    );
    expect(board.movable).toBeUndefined();
    expect(board.shapes).toEqual([{ orig: round.answers[0], brush: 'green' }]);
  });

  it('lets the side to move play the written move only while live', () => {
    const round = roundOf('read');
    const turn = new Chess(round.fen).turn() === 'w' ? 'white' : 'black';
    const board = visionBoard(startRun(round), true);
    expect(board).toMatchObject({ fen: round.fen, orientation: turn, movable: turn, shapes: [] });
    expect(board.dests.get(round.uci.slice(0, 2))).toContain(round.uci.slice(2, 4));
    expect(visionBoard(startRun(round), false).movable).toBeUndefined();
  });

  it('shows the move to write as an arrow on a still board', () => {
    const round = roundOf('write');
    const board = visionBoard(startRun(round), true);
    expect(board.movable).toBeUndefined();
    expect(board.shapes).toEqual([
      { orig: round.uci.slice(0, 2), dest: round.uci.slice(2, 4), brush: 'blue' },
    ]);
  });
});
