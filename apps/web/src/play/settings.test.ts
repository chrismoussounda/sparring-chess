import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, timeControlOf, toGameStart } from './settings.js';

describe('toGameStart', () => {
  it('builds a standard game', () => {
    expect(toGameStart(DEFAULT_SETTINGS)).toEqual({
      type: 'game.start',
      color: 'random',
      rating: 1200,
      personality: 'human',
      timeControl: { initialMs: 900_000, incrementMs: 10_000 },
    });
  });

  it('plays the opening moves first', () => {
    const start = toGameStart({ ...DEFAULT_SETTINGS, start: { kind: 'opening', id: 'london' } });
    expect(start?.moves).toEqual(['d2d4', 'd7d5', 'g1f3', 'g8f6', 'c1f4']);
  });

  it('asks for chances only when the player wants them', () => {
    const start = toGameStart({
      ...DEFAULT_SETTINGS,
      opportunity: 'hint',
      opportunityLevel: 'beginner',
    });
    expect(start).toMatchObject({ opportunity: 'hint', opportunityLevel: 'beginner' });
  });

  it('refuses an invalid FEN', () => {
    expect(toGameStart({ ...DEFAULT_SETTINGS, start: { kind: 'fen', fen: 'nope' } })).toBeNull();
  });
});

describe('timeControlOf', () => {
  it('clamps a custom time control', () => {
    const custom = { ...DEFAULT_SETTINGS, timeControl: 'custom' as const };
    expect(timeControlOf({ ...custom, customMinutes: 0, customIncrement: 99 })).toEqual({
      initialMs: 60_000,
      incrementMs: 60_000,
    });
    expect(timeControlOf({ ...DEFAULT_SETTINGS, timeControl: 'untimed' })).toBeNull();
  });
});
