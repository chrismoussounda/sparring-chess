import { SQUARES, squareColour } from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { nextRound, pick, solved, startRun, type VisionRun } from './run.js';
import { detourStep, ownSquares, quietMove, roundOf, shortestStep, toPick } from './testRounds.js';

const walk = (run: VisionRun, step: (run: VisionRun) => ReturnType<typeof shortestStep>) => {
  while (solved(run) === null) run = pick(run, step(run));
  return run;
};

describe('square rounds', () => {
  it('finds the square on the board', () => {
    const round = roundOf('find');
    const run = startRun(round);
    expect(solved(run)).toBeNull();
    expect(solved(pick(run, { kind: 'square', square: round.square }))).toBe(true);
    const other = roundOf('name').choices.find((s) => s !== round.square)!;
    expect(solved(pick(run, { kind: 'square', square: other }))).toBe(false);
  });

  it('names the circled square among the choices', () => {
    const round = roundOf('name');
    const run = startRun(round);
    expect(solved(pick(run, { kind: 'choice', value: round.square }))).toBe(true);
    const wrong = round.choices.find((s) => s !== round.square)!;
    expect(solved(pick(run, { kind: 'choice', value: wrong }))).toBe(false);
  });

  it('tells the colour of the named square', () => {
    const round = roundOf('colour');
    const run = startRun(round);
    const colour = squareColour(round.square);
    expect(solved(pick(run, { kind: 'choice', value: colour }))).toBe(true);
    const other = colour === 'light' ? 'dark' : 'light';
    expect(solved(pick(run, { kind: 'choice', value: other }))).toBe(false);
  });

  it('ignores picks of the wrong kind', () => {
    const run = startRun(roundOf('find'));
    expect(pick(run, { kind: 'choice', value: 'a1' })).toBe(run);
  });
});

describe('route and capture rounds', () => {
  it('is right when the knight arrives in the fewest moves', () => {
    const round = roundOf('route');
    const end = walk(startRun(round), shortestStep);
    expect(end.at).toBe(round.to);
    expect(end.moves).toBe(round.fewest);
    expect(solved(end)).toBe(true);
  });

  it('is wrong when the knight takes a longer way', () => {
    const round = roundOf('route');
    const end = walk(pick(startRun(round), detourStep(startRun(round))), shortestStep);
    expect(end.moves).toBeGreaterThan(round.fewest);
    expect(solved(end)).toBe(false);
  });

  it('takes every pawn, for each piece', () => {
    for (const index of [0, 1, 2]) {
      const round = roundOf('capture', 3, index);
      const end = walk(startRun(round), shortestStep);
      expect(end.taken.toSorted()).toEqual(round.pawns.toSorted());
      expect(end.moves).toBe(round.fewest);
      expect(solved(end)).toBe(true);
    }
  });

  it('counts a pawn once when the piece comes back to its square', () => {
    const round = roundOf('capture', 3, 0);
    let run = startRun(round);
    while (run.taken.length === 0) run = pick(run, shortestStep(run));
    const pawn = run.at!;
    const away = SQUARES.find((s) => s !== pawn && !round.pawns.includes(s))!;
    run = pick(pick(run, { kind: 'move', from: pawn, to: away }), {
      kind: 'move',
      from: away,
      to: pawn,
    });
    expect(run.taken).toEqual([pawn]);
    expect(solved(run)).toBeNull();
  });

  it('only moves the piece from where it stands', () => {
    const run = startRun(roundOf('route'));
    const step = shortestStep(run);
    expect(pick(run, { ...step, from: step.to })).toBe(run);
  });
});

describe('position rounds', () => {
  it('counts each check once and is right with no wrong pick', () => {
    const round = roundOf('checks');
    let run = startRun(round);
    run = pick(run, toPick(round.answers[0]!));
    run = pick(run, toPick(round.answers[0]!));
    expect(run.found).toEqual([round.answers[0]]);
    for (const uci of round.answers.slice(1)) run = pick(run, toPick(uci));
    expect(solved(run)).toBe(true);
  });

  it('marks a quiet move as a miss and the round as wrong', () => {
    const round = roundOf('checks');
    let run = pick(startRun(round), quietMove(round));
    const quiet = quietMove(round);
    expect(run.miss).toBe(quiet.from + quiet.to);
    expect(run.wrong).toBe(1);
    for (const uci of round.answers) run = pick(run, toPick(uci));
    expect(run.miss).toBeNull();
    expect(solved(run)).toBe(false);
  });

  it('finds attacked pieces and ignores squares without an own piece', () => {
    const round = roundOf('attacked');
    const own = ownSquares(round.fen);
    let run = startRun(round);
    const notOwn = SQUARES.find((s) => !own.includes(s))!;
    expect(pick(run, { kind: 'square', square: notOwn })).toBe(run);
    const safe = own.find((s) => !round.answers.includes(s))!;
    run = pick(run, { kind: 'square', square: safe });
    expect(run.miss).toBe(safe);
    for (const square of round.answers) run = pick(run, { kind: 'square', square });
    expect(run.found).toEqual(round.answers);
    expect(solved(run)).toBe(false);
  });
});

describe('notation rounds', () => {
  it('is right when the written move is played', () => {
    const round = roundOf('read');
    expect(solved(pick(startRun(round), toPick(round.uci)))).toBe(true);
    const other = new Chess(round.fen)
      .moves({ verbose: true })
      .find((m) => m.from + m.to !== round.uci)!;
    expect(solved(pick(startRun(round), toPick(other.from + other.to)))).toBe(false);
    expect(pick(startRun(round), { kind: 'choice', value: round.san }).last).toBeNull();
  });

  it('is right only for the spelling of the arrow move', () => {
    const round = roundOf('write');
    const wrong = round.choices.find((c) => c !== round.san)!;
    expect(solved(pick(startRun(round), { kind: 'choice', value: round.san }))).toBe(true);
    expect(solved(pick(startRun(round), { kind: 'choice', value: wrong }))).toBe(false);
    expect(pick(startRun(round), toPick(round.uci)).last).toBeNull();
  });
});

describe('nextRound', () => {
  it('scores right rounds and keeps how the last one ended', () => {
    const first = roundOf('find');
    const second = roundOf('find', 2);
    const right = nextRound(
      pick(startRun(first), { kind: 'square', square: first.square }),
      second,
    );
    expect(right).toMatchObject({ index: 1, score: 1, round: second, found: [], miss: null });
    expect(right.last).toEqual({ right: true, round: first, moves: 0 });

    const route = roundOf('route');
    const wrong = nextRound(pick(startRun(route), shortestStep(startRun(route))), second);
    expect(wrong.score).toBe(0);
    expect(wrong.last).toEqual({ right: false, round: route, moves: 1 });
    expect(wrong.at).toBeNull();
  });
});

describe('run log', () => {
  it('keeps every finished round in order', () => {
    const first = roundOf('find');
    const second = roundOf('find', 2);
    let run = pick(startRun(first), { kind: 'square', square: first.square });
    run = nextRound(run, second);
    run = nextRound(run, roundOf('find', 3));
    expect(run.log.map((r) => [r.round, r.right])).toEqual([
      [first, true],
      [second, false],
    ]);
  });
});
