import { describe, expect, it } from 'vitest';
import { replay, START_FEN } from '../chess/index.js';
import { OPENINGS } from './openings.js';
import { clientMessageSchema, serverMessageSchema } from './protocol.js';
import { clampRating } from './strength.js';
import {
  formatClock,
  formatTimeControl,
  parseTimeControl,
  TIME_CONTROL_PRESETS,
  timeClassOfControl,
} from './time-control.js';

describe('openings', () => {
  it('are legal lines with unique ids', () => {
    for (const opening of OPENINGS) expect(() => replay(START_FEN, opening.moves)).not.toThrow();
    expect(new Set(OPENINGS.map((o) => o.id)).size).toBe(OPENINGS.length);
  });
});

describe('clampRating', () => {
  it('keeps ratings within the slider range', () => {
    expect(clampRating(100)).toBe(400);
    expect(clampRating(1234.6)).toBe(1235);
    expect(clampRating(4000)).toBe(2800);
  });
});

describe('time controls', () => {
  it('formats presets', () => {
    expect(formatTimeControl(TIME_CONTROL_PRESETS['15+10'])).toBe('15+10');
    expect(formatTimeControl(TIME_CONTROL_PRESETS.untimed)).toBe('∞');
  });

  it('buckets time controls like imported games', () => {
    expect(timeClassOfControl(TIME_CONTROL_PRESETS['10+0'])).toBe('rapid');
    expect(timeClassOfControl({ initialMs: 180_000, incrementMs: 2000 })).toBe('blitz');
    expect(timeClassOfControl(TIME_CONTROL_PRESETS['30+0'])).toBe('classical');
    expect(timeClassOfControl(null)).toBeNull();
  });

  it('reads PGN time controls the board can play', () => {
    expect(parseTimeControl('600')).toEqual({ initialMs: 600_000, incrementMs: 0 });
    expect(parseTimeControl('900+10')).toEqual({ initialMs: 900_000, incrementMs: 10_000 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect(parseTimeControl('30')).toBeNull();
    expect(parseTimeControl(null)).toBeNull();
  });

  it('formats clocks with tenths under ten seconds', () => {
    expect(formatClock(600_000)).toBe('10:00');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(9_450)).toBe('0:09.4');
    expect(formatClock(-5)).toBe('0:00.0');
  });
});

describe('protocol', () => {
  it('fills defaults on game.start', () => {
    const message = clientMessageSchema.parse({
      type: 'game.start',
      color: 'random',
      rating: 1100,
      timeControl: null,
    });
    expect(message).toMatchObject({ mode: 'normal', personality: 'limited', moves: [] });
  });

  it('takes a move that asks for the beginner coach first, and its warning', () => {
    expect(clientMessageSchema.parse({ type: 'move', uci: 'd1h5', ask: true })).toMatchObject({
      ask: true,
    });
    const warning = {
      type: 'move.warning',
      warning: { uci: 'd1h5', mate: null, hanging: [{ square: 'h5', piece: 'q' }], loss: 9 },
    };
    expect(serverMessageSchema.parse(warning)).toEqual(warning);
    expect(
      serverMessageSchema.safeParse({
        ...warning,
        warning: { ...warning.warning, hanging: [{ square: 'e1', piece: 'k' }] },
      }).success,
    ).toBe(false);
  });

  it('rejects malformed moves and ratings', () => {
    expect(clientMessageSchema.safeParse({ type: 'move', uci: 'e2e9' }).success).toBe(false);
    expect(
      clientMessageSchema.safeParse({
        type: 'game.start',
        color: 'white',
        rating: 3000,
        timeControl: null,
      }).success,
    ).toBe(false);
  });

  it('takes an optional mistake for a revenge game', () => {
    const start = { type: 'game.start', color: 'white', rating: 1100, timeControl: null };
    const auto = clientMessageSchema.parse({ ...start, revenge: {} });
    expect(auto).toMatchObject({ revenge: {} });
    const id = '6f1c0d52-8d3e-4c1e-9a77-2b8f6f3f5a10';
    expect(clientMessageSchema.parse({ ...start, revenge: { mistakeId: id } })).toMatchObject({
      revenge: { mistakeId: id },
    });
    expect(
      clientMessageSchema.safeParse({ ...start, revenge: { mistakeId: 'nope' } }).success,
    ).toBe(false);
  });

  it("names the account's player, and drops a malformed name instead of the game", () => {
    const start = { type: 'game.start', color: 'white', rating: 1100, timeControl: null };
    expect(clientMessageSchema.parse({ ...start, player: 'Bob' })).toMatchObject({ player: 'bob' });
    const odd = clientMessageSchema.parse({ ...start, player: 'not a name!' });
    expect(odd).toMatchObject({ type: 'game.start', player: undefined });
  });

  it('parses revenge results', () => {
    const message = {
      type: 'revenge.result',
      result: { ply: 21, outcome: 'repeated', played: 'Nxe5', fen: START_FEN },
    };
    expect(serverMessageSchema.parse(message)).toEqual(message);
    expect(
      serverMessageSchema.safeParse({ ...message, result: { ...message.result, outcome: 'meh' } })
        .success,
    ).toBe(false);
  });

  it('parses server messages', () => {
    const message = { type: 'engine.move', uci: 'e7e5', clocks: null };
    expect(serverMessageSchema.parse(message)).toEqual(message);
  });
});
