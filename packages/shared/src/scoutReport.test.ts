import { describe, expect, it } from 'vitest';
import { buildScout, recordItem } from './scoutReport.js';
import { replayScoutGame, scoutStyle, type ScoutGame } from './scoutStyle.js';

const clock = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function pgn(sans: string[], options: { clocks?: number[]; termination?: string } = {}) {
  const moves = sans
    .map((san, i) => {
      const number = i % 2 === 0 ? `${i / 2 + 1}. ` : `${(i - 1) / 2 + 1}... `;
      const time = options.clocks ? ` {[%clk ${clock(options.clocks[i]!)}]}` : '';
      return `${number}${san}${time}`;
    })
    .join(' ');
  const termination = options.termination ? `[Termination "${options.termination}"]\n` : '';
  return `[White "a"]\n[Black "b"]\n${termination}\n${moves}`;
}

function game(sans: string[], overrides: Partial<ScoutGame> = {}, clocks?: number[]): ScoutGame {
  return {
    color: 'white',
    result: '1-0',
    pgn: pgn(sans, { clocks }),
    timeControl: '300+0',
    openingName: null,
    accuracy: null,
    evals: null,
    classes: null,
    ...overrides,
  };
}

const ITALIAN = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O', 'Nf6'];
// White trades on c6, Black takes back with a pawn and later checks.
const EXCHANGE = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'd3', 'Bb4+', 'c3', 'Bd6'];
const QUEENS_OFF = ['d4', 'd5', 'c4', 'dxc4', 'e3', 'e5', 'Bxc4', 'exd4', 'Qxd4', 'Qxd4', 'exd4'];

describe('replayScoutGame', () => {
  it('reads captures, checks, trades, castling, phases and clocks', () => {
    const replayed = replayScoutGame(
      game(
        EXCHANGE,
        {},
        [
          299_000, 299_000, 297_000, 298_000, 290_000, 297_000, 280_000, 296_000, 279_000, 295_000,
          278_000, 290_000,
        ],
      ),
    )!;
    expect(replayed.plies.map((p) => p.san)).toEqual(EXCHANGE);
    expect(replayed.plies[6]).toMatchObject({ capture: true, trade: true, side: 'white' });
    expect(replayed.plies[7]).toMatchObject({ capture: true, trade: false });
    expect(replayed.plies[9]!.check).toBe(true);
    expect(replayed.plies[0]!.phase).toBe('opening');
    expect(replayed.plies[3]!.clockMs).toBe(298_000);
    expect(replayed.queensOffAt).toBeNull();
    expect(replayScoutGame(game(ITALIAN))!.plies[6]!.castle).toBe('kingside');
  });

  it('finds when the queens came off', () => {
    expect(replayScoutGame(game(QUEENS_OFF))!.queensOffAt).toBe(11);
  });

  it('skips a game it cannot read', () => {
    expect(replayScoutGame(game([], { pgn: 'not a game' }))).toBeNull();
  });
});

const style = (games: ScoutGame[]) => scoutStyle(games.map((g) => replayScoutGame(g)!));

describe('scoutStyle', () => {
  it('compares their captures and trades with their opponents in the same games', () => {
    const s = style([game(EXCHANGE)]);
    // White: Bxc6 out of 6 moves and no check; Black: dxc6 and Bb4+ out of 6, no trade.
    expect(s.rates).toEqual({ captures: 1 / 6, checks: 0, trades: 1 / 6 });
    expect(s.aggression).toBe(-0.5);
    expect(s.tradeTendency).toBe(0);
  });

  it('caps the biases', () => {
    const s = style([game(EXCHANGE, { color: 'black', result: '0-1' })]);
    expect(s.aggression).toBe(1);
  });

  it('counts queen trades by move 20 among games that got that far or traded them', () => {
    const s = style([game(QUEENS_OFF), game(ITALIAN)]);
    expect(s.queensOff).toEqual({ games: 1, share: 1 });
  });

  it('counts castling sides', () => {
    const s = style([game(ITALIAN), game(ITALIAN, { color: 'black', result: '0-1' })]);
    expect(s.castling).toEqual({ games: 1, kingside: 1, queenside: 0, none: 0 });
  });

  it('splits their clock by phase and spots time trouble', () => {
    const base = 300_000;
    const clocks = [290_000, 299_000, 260_000, 298_000, 200_000, 297_000, 20_000, 296_000];
    const s = style([game(ITALIAN, {}, clocks), game(ITALIAN)]);
    expect(s.clock!.games).toBe(1);
    expect(s.clock!.phaseShare.opening).toBeCloseTo(1);
    expect(s.clock!.moveShare.opening).toBeCloseTo((base - 20_000) / base / 4);
    expect(s.clock!.timeTrouble).toBe(1);
  });

  it('reads no clock in a daily game', () => {
    const clocks = ITALIAN.map(() => 100_000);
    expect(style([game(ITALIAN, { timeControl: '1/86400' }, clocks)]).clock).toBeNull();
  });

  it('counts losses on time', () => {
    const lost = game(ITALIAN, { result: '0-1' });
    lost.pgn = pgn(ITALIAN, { termination: 'b won on time' });
    const won = game(ITALIAN);
    won.pgn = pgn(ITALIAN, { termination: 'a won on time' });
    expect(style([lost, won])).toMatchObject({ losses: 1, timeouts: 1 });
  });

  it('judges their moves from evaluations, or from classes when a full analysis gave them', () => {
    // White's 3rd move (ply 5) drops from +30 to -300: a blunder in the opening.
    const evals = [30, 30, 30, 30, -300, -300, -300, -300];
    const fromEvals = style([game(ITALIAN, { result: '0-1', evals })]).engine!;
    expect(fromEvals).toMatchObject({ games: 1, blunders: 1, mistakes: 0 });
    expect(fromEvals.lossesByPhase).toEqual({ opening: 1, middlegame: 0, endgame: 0, none: 0 });

    const classes = ['good', 'good', 'mistake', 'good', 'good', 'good', 'blunder', 'good'];
    const fromClasses = style([game(ITALIAN, { evals, classes })]).engine!;
    expect(fromClasses).toMatchObject({ blunders: 1, mistakes: 1 });

    expect(style([game(ITALIAN, { evals: [] })]).engine).toBeNull();
  });
});

describe('buildScout', () => {
  const many = (n: number, g: () => ScoutGame) => Array.from({ length: n }, g);

  it('names their first move, their answers and their worst and best openings', () => {
    const games = [
      ...many(6, () => game(ITALIAN, { openingName: 'Italian Game: Giuoco Piano' })),
      ...many(5, () =>
        game(ITALIAN, { color: 'black', result: '1-0', openingName: 'Italian Game' }),
      ),
      ...many(2, () => game(QUEENS_OFF, { color: 'black', result: '1/2-1/2' })),
    ];
    const { report } = buildScout(games);
    expect(report.openings[0]).toEqual({
      color: 'white',
      name: 'Italian Game',
      games: 6,
      share: 1,
      score: 1,
    });
    expect(report.items).toContainEqual({
      kind: 'first-move',
      san: 'e4',
      games: 6,
      share: 1,
      score: 1,
    });
    expect(report.items).toContainEqual({
      kind: 'reply',
      against: 'e4',
      san: 'e5',
      opening: 'Italian Game',
      games: 5,
      share: 1,
    });
    expect(report.items).toContainEqual({
      kind: 'weak-opening',
      color: 'black',
      opening: 'Italian Game',
      games: 5,
      score: 0,
    });
    expect(report.items).toContainEqual({
      kind: 'strong-opening',
      color: 'white',
      opening: 'Italian Game',
      games: 6,
      score: 1,
    });
    // Two games against 1.d4 are too few to report.
    expect(report.items.filter((i) => i.kind === 'reply')).toHaveLength(1);
  });

  it('reports style habits only past the thresholds', () => {
    const quiet = buildScout(many(4, () => game(QUEENS_OFF))).report.items;
    expect(quiet.map((i) => i.kind)).not.toContain('queens-off');

    const items = buildScout(many(5, () => game(QUEENS_OFF))).report.items;
    expect(items).toContainEqual({ kind: 'queens-off', share: 1, games: 5 });
  });

  it('reports where they lose, their blunders and their clock', () => {
    const evals = [30, 30, 30, 30, -300, -300, -300, -300];
    const clocks = [290_000, 299_000, 260_000, 298_000, 200_000, 297_000, 150_000, 296_000];
    const items = buildScout(many(5, () => game(ITALIAN, { result: '0-1', evals }, clocks))).report
      .items;
    expect(items).toContainEqual({ kind: 'loses-in', phase: 'opening', losses: 5, share: 1 });
    expect(items).toContainEqual({ kind: 'blunders', perGame: 1, games: 5 });
    expect(items).toContainEqual({
      kind: 'clock',
      phaseShare: { opening: 1, middlegame: 0, endgame: 0 },
      games: 5,
    });
    expect(items.map((i) => i.kind)).not.toContain('time-trouble');
  });

  it('adds the viewer’s record only when they played', () => {
    expect(recordItem({ wins: 0, draws: 0, losses: 0 })).toBeNull();
    expect(recordItem({ wins: 2, draws: 0, losses: 1 })).toEqual({
      kind: 'record',
      wins: 2,
      draws: 0,
      losses: 1,
    });
  });
});
