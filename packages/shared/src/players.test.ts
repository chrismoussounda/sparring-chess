import { describe, expect, it } from 'vitest';
import { analysisPace, handleFromName, parsePlayerName } from './players.js';
import {
  createPlayerSchema,
  playerHandleSchema,
  playerNameSchema,
  updatePlayerSchema,
} from './players.schema.js';

const fixed = (n: number) => () => n;

describe('handleFromName', () => {
  it('slugs the name and adds a dot and a suffix', () => {
    expect(handleFromName('Ana', 2, fixed(0))).toBe('ana.aa');
    expect(handleFromName('Ana Lucía', 2, fixed(0.99))).toBe('ana-lucia.99');
    expect(handleFromName("Zoë O'Brien", 3, fixed(0))).toBe('zoe-o-brien.aaa');
  });

  it('pads a name too short or with no Latin letters', () => {
    expect(handleFromName('A', 2, fixed(0))).toBe('playera.aa');
    expect(handleFromName('Дима', 2, fixed(0))).toBe('player.aa');
  });

  it('keeps the slug short and without a trailing dash', () => {
    const handle = handleFromName('Maximilian Alexander von Habsburg', 2, fixed(0));
    expect(handle).toBe('maximilian-alexander.aa');
    expect(playerHandleSchema.parse(handle)).toBe(handle);
  });

  it('always gives a valid handle that no chess.com username can be', () => {
    for (const name of ['Ana', 'É', '42', 'Jean-Luc', '—x—', 'ab cd']) {
      const handle = handleFromName(name);
      expect(playerHandleSchema.safeParse(handle).success).toBe(true);
      expect(handle).toContain('.');
    }
  });
});

describe('player schemas', () => {
  it('changes the coach support within 0 to 3, and needs some change', () => {
    expect(updatePlayerSchema.safeParse({ coachSupport: 0 }).success).toBe(true);
    expect(updatePlayerSchema.safeParse({ coachSupport: 4 }).success).toBe(false);
    expect(updatePlayerSchema.safeParse({}).success).toBe(false);
  });

  it('reads handles case-insensitively', () => {
    expect(playerHandleSchema.parse('Ana.K7')).toBe('ana.k7');
    expect(playerHandleSchema.parse('Hikaru')).toBe('hikaru');
    expect(playerHandleSchema.safeParse('ana.').success).toBe(false);
    expect(playerHandleSchema.safeParse('a.b.c').success).toBe(false);
  });

  it('accepts names with accents and refuses symbols', () => {
    expect(playerNameSchema.parse('  Léa  ')).toBe('Léa');
    expect(playerNameSchema.safeParse('<b>').success).toBe(false);
    expect(playerNameSchema.safeParse('').success).toBe(false);
  });

  it('checks a name without zod the same way', () => {
    expect(parsePlayerName('  Léa  ')).toBe('Léa');
    expect(parsePlayerName('<b>')).toBeNull();
    expect(parsePlayerName('   ')).toBeNull();
    expect(parsePlayerName('a'.repeat(24))).toBe('a'.repeat(24));
    expect(parsePlayerName('a'.repeat(25))).toBeNull();
  });

  it('creates a player from a chess.com username or a name', () => {
    expect(createPlayerSchema.parse({ username: 'Hikaru' })).toEqual({ username: 'hikaru' });
    expect(createPlayerSchema.parse({ name: 'Ana', new: true })).toEqual({
      name: 'Ana',
      new: true,
    });
    expect(createPlayerSchema.safeParse({ name: 'Ana' }).success).toBe(false);
  });
});

describe('analysisPace', () => {
  const now = 1_000_000_000;
  const every = (ms: number, n: number) => Array.from({ length: n }, (_, i) => now - i * ms);

  it('gives the median seconds between the latest finished games', () => {
    expect(analysisPace(every(25_000, 11), now)).toBe(25);
    expect(analysisPace([now, now - 20_000, now - 50_000, now - 70_000], now)).toBe(20);
  });

  it('leaves out one idle stretch between imports', () => {
    const times = [...every(30_000, 6), now - 2 * 86_400_000, now - 2 * 86_400_000 - 30_000];
    expect(analysisPace(times, now)).toBe(30);
  });

  it('waits for three finished games', () => {
    expect(analysisPace(every(25_000, 2), now)).toBeNull();
  });

  it('gives none once the worker has stopped finishing games', () => {
    expect(analysisPace(every(25_000, 5), now + 4 * 60_000)).toBe(25);
    expect(analysisPace(every(25_000, 5), now + 6 * 60_000)).toBeNull();
    expect(analysisPace(every(60_000, 5), now + 9 * 60_000)).toBe(60);
  });
});
