import { describe, expect, it } from 'vitest';
import { START_FEN } from '@sparring/shared';
import {
  DEFAULT_SETTINGS,
  playFrom,
  revengeOn,
  settingsToSave,
  timeControlOf,
  toGameStart,
  toRevengeJump,
  presetOf,
} from './settings.js';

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

  it('lets the server pick the rating of a "Grows with me" game', () => {
    expect(toGameStart({ ...DEFAULT_SETTINGS, adaptive: true })?.mode).toBe('adaptive');
    expect(
      toGameStart({ ...DEFAULT_SETTINGS, adaptive: true, personality: 'full' }),
    ).not.toHaveProperty('mode');
    const scout = { scoutId: crypto.randomUUID() };
    expect(toGameStart({ ...DEFAULT_SETTINGS, adaptive: true, imitate: scout })).not.toHaveProperty(
      'mode',
    );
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

  it('asks for a revenge game without a start position', () => {
    const opening = { ...DEFAULT_SETTINGS, start: { kind: 'opening' as const, id: 'london' } };
    const auto = toGameStart(revengeOn(opening, null));
    expect(auto?.revenge).toEqual({});
    expect(auto?.moves).toBeUndefined();
    const id = '00000000-0000-4000-8000-000000000001';
    const pick = (kind: 'mistake' | 'pitfall') =>
      toGameStart(revengeOn(DEFAULT_SETTINGS, { kind, id }))?.revenge;
    expect(pick('mistake')).toEqual({ mistakeId: id });
    expect(pick('pitfall')).toEqual({ pitfallId: id });
    expect(
      toGameStart(revengeOn(DEFAULT_SETTINGS, { kind: 'mistake', id, jump: true }))?.revenge,
    ).toEqual({ mistakeId: id, jump: true });
  });

  it('refuses an invalid FEN', () => {
    expect(toGameStart({ ...DEFAULT_SETTINGS, start: { kind: 'fen', fen: 'nope' } })).toBeNull();
  });

  it('plays a scouted player with Maia from the chosen start, never a revenge', () => {
    const imitate = { scoutId: '6f1c2f7e-5d0a-4c55-9a43-6a4f0f5c1d2e' };
    const start = toGameStart({
      ...revengeOn(DEFAULT_SETTINGS, null),
      personality: 'full',
      start: { kind: 'opening', id: 'london' },
      imitate,
    });
    expect(start).toMatchObject({ personality: 'human', imitate, startFen: START_FEN });
    expect(start?.revenge).toBeUndefined();
  });
});

describe('toRevengeJump', () => {
  const game = {
    color: 'black' as const,
    rating: 1500,
    personality: 'human' as const,
    opportunity: 'off' as const,
    timeControl: { initialMs: 180_000, incrementMs: 0 },
  };
  const id = '0c800c03-5b6e-4d1f-9a2b-3c4d5e6f7a8b';

  it('asks the server for the target position with the same opponent', () => {
    expect(toRevengeJump(game, { kind: 'mistake', id }, 'normal')).toEqual({
      type: 'game.start',
      color: 'black',
      rating: 1500,
      personality: 'human',
      timeControl: { initialMs: 180_000, incrementMs: 0 },
      revenge: { mistakeId: id, jump: true },
    });
  });

  it('keeps a "Grows with me" game in that mode', () => {
    expect(toRevengeJump({ ...game, adaptive: true }, { kind: 'mistake', id }, 'normal').mode).toBe(
      'adaptive',
    );
  });

  it('jumps to a common mistake at the player level by its id', () => {
    expect(toRevengeJump(game, { kind: 'pitfall', id }, 'normal').revenge).toEqual({
      pitfallId: id,
      jump: true,
    });
  });

  it('keeps chances on when the game had them', () => {
    expect(
      toRevengeJump({ ...game, opportunity: 'on' }, { kind: 'mistake', id }, 'beginner'),
    ).toMatchObject({
      opportunity: 'on',
      opportunityLevel: 'beginner',
    });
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

describe('playFrom', () => {
  it('starts from the position with the side to move', () => {
    const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 6 5';
    const settings = playFrom({ ...DEFAULT_SETTINGS, color: 'black', rating: 1500 }, fen);
    expect(settings).toMatchObject({ start: { kind: 'fen', fen }, color: 'white', rating: 1500 });
    expect(toGameStart(settings)).toMatchObject({ startFen: fen, color: 'white' });
  });

  it('plays Black when Black is to move', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    expect(playFrom(DEFAULT_SETTINGS, fen).color).toBe('black');
  });
});

describe('settingsToSave', () => {
  it('never saves a scouted opponent or their rating', () => {
    const saved = { ...DEFAULT_SETTINGS, rating: 1500, personality: 'limited' as const };
    const next = { ...saved, rating: 1100, personality: 'human' as const, takebacks: false };
    expect(settingsToSave({ ...next, imitate: { scoutId: 'x' } }, saved, null)).toEqual({
      ...saved,
      takebacks: false,
    });
  });

  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const saved = { ...DEFAULT_SETTINGS, color: 'white' as const };

  it('keeps the saved start and colour after playing from a position', () => {
    const next = { ...playFrom(saved, fen), rating: 1600 };
    expect(settingsToSave(next, saved, fen)).toEqual({ ...saved, rating: 1600 });
  });

  it('does not keep a chosen mistake as the default', () => {
    const next = revengeOn(saved, { kind: 'pitfall', id: '00000000-0000-4000-8000-000000000001' });
    expect(settingsToSave(next, saved, null).revenge).toEqual({ kind: 'off' });
    expect(settingsToSave(revengeOn(saved, null), saved, null).revenge).toEqual({ kind: 'auto' });
  });

  it('saves a position the player chose', () => {
    const next = playFrom(saved, fen);
    expect(settingsToSave(next, saved, null)).toBe(next);
  });
});

describe('presetOf', () => {
  it('names the preset of a rating, if any', () => {
    expect(presetOf(1200)).toBe('club');
    expect(presetOf(1250)).toBeNull();
  });
});
