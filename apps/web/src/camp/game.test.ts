import { START_FEN, type CampPrinciple, type CampTurn, type CampVerdict } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  answersCard,
  branchMoves,
  openingPreview,
  campSummary,
  judgedOf,
  judgedSoFar,
  movesAfter,
  retry,
  type CampStep,
  helpedTurn,
} from './game.js';

const turn = (reply: string | null): CampTurn => ({
  judged: null,
  reply: reply ? { uci: reply, san: reply, text: '' } : null,
  branches: [],
  brief: { structure: null, lines: [] },
  over: false,
});

describe('camp game', () => {
  it('previews where the chosen opening leads, or the start without one', () => {
    expect(openingPreview('sicilian')).toEqual({
      fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      lastMove: ['c7', 'c5'],
    });
    expect(openingPreview(null).fen).toBe(START_FEN);
    expect(openingPreview('unknown').lastMove).toBeUndefined();
  });

  it('only takes a move played from the card position as its answer', () => {
    const card = ['e2e4', 'c7c5'];
    expect(answersCard(card, ['e2e4', 'c7c5', 'g1f3'])).toBe(true);
    expect(answersCard(card, ['e2e4', 'e7e5', 'g1f3'])).toBe(false);
    expect(answersCard(card, ['e2e4', 'c7c5'])).toBe(false);
    expect(answersCard(card, ['e2e4', 'c7c5', 'g1f3', 'd7d6'])).toBe(false);
  });

  it('adds the reply to the moves sent', () => {
    expect(movesAfter(turn('e7e5'), ['e2e4'])).toEqual(['e2e4', 'e7e5']);
    expect(movesAfter(turn(null), [])).toEqual([]);
    expect(movesAfter(turn('c7c5'), ['e2e4', 'c7c5'])).toEqual(['e2e4', 'c7c5']);
  });

  it('does not count the last move of a reopened camp twice', () => {
    const judged = (verdict: CampVerdict): CampTurn => ({
      ...turn(null),
      judged: { uci: 'h5f7', san: 'Qxf7#', verdict, principles: [], drop: 0, best: null, text: '' },
    });
    const saved = { judged: [{ verdict: 'loose' as const, principles: [] }] };
    const reopened: CampStep = { moves: ['h5f7'], turn: judged('logical') };
    const next: CampStep = { moves: ['h5f7', 'a2a3'], turn: judged('mistake') };
    const verdicts = (...args: Parameters<typeof judgedSoFar>) =>
      judgedSoFar(...args).map((j) => j.verdict);
    expect(verdicts(saved, [])).toEqual(['loose']);
    expect(verdicts(saved, [reopened])).toEqual(['loose']);
    expect(verdicts(saved, [reopened, next])).toEqual(['loose', 'mistake']);
    expect(verdicts(null, [reopened, next])).toEqual(['logical', 'mistake']);
  });

  it('goes back one position but keeps the first', () => {
    const steps: CampStep[] = [
      { moves: [], turn: turn(null) },
      { moves: ['e2e4', 'e7e5'], turn: turn('e7e5') },
    ];
    expect(retry(steps)).toEqual([steps[0]]);
    expect(retry([steps[0]!])).toEqual([steps[0]]);
  });

  it('swaps the reply for a branch', () => {
    expect(branchMoves({ moves: ['e2e4', 'e7e5'], turn: turn('e7e5') }, 'c7c5')).toEqual([
      'e2e4',
      'c7c5',
    ]);
  });

  it('sums up the judged moves on the board', () => {
    const judged = (verdict: CampVerdict, principles: CampPrinciple[]): CampTurn => ({
      ...turn(null),
      judged: { uci: 'a', san: 'a', verdict, principles, drop: 0, best: null, text: '' },
    });
    const summary = campSummary([
      { verdict: 'logical', principles: ['develops'] },
      ...judgedOf([
        { moves: [], turn: turn(null) },
        { moves: [], turn: judged('logical', ['develops', 'contests-centre']) },
        { moves: [], turn: judged('loose', ['develops', 'early-queen']) },
        { moves: [], turn: judged('mistake', []) },
      ]),
    ]);
    expect(summary).toEqual({
      moves: 4,
      verdicts: { logical: 2, loose: 1, inaccurate: 0, mistake: 1 },
      followed: [
        { principle: 'develops', count: 3 },
        { principle: 'contests-centre', count: 1 },
      ],
      broken: [{ principle: 'early-queen', count: 1 }],
    });
  });
});

describe('helpedTurn', () => {
  const judged = {
    ...{ uci: 'e2e4', san: 'e4', verdict: 'logical' as const, principles: [] },
    ...{ drop: 0, best: null, text: 'e4 claims the centre.' },
  };
  const full: CampTurn = {
    ...turn('e7e5'),
    judged,
    branches: [{ uci: 'c7c5', san: 'c5', share: 0.4 }],
    brief: { structure: null, lines: ['Develop.'] },
  };

  it('fades from advice and verdicts to nothing, and never offers another reply', () => {
    expect(helpedTurn(full, 'full')).toEqual({ ...full, branches: [] });
    expect(helpedTurn(full, 'verdict')).toMatchObject({
      judged,
      reply: full.reply,
      brief: { lines: [] },
    });
    expect(helpedTurn(full, 'none')).toMatchObject({ judged: null, reply: null, over: false });
  });
});
