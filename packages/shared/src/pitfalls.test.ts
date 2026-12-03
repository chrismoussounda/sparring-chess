import { describe, expect, it } from 'vitest';
import { automaticPitfall, pickPitfall, pitfallStatus } from './pitfalls.js';

describe('pitfallStatus', () => {
  const avoided = { outcome: 'fixed' as const, helped: false };
  const fell = { outcome: 'repeated' as const, helped: false };

  it('is new until a game reaches it', () => {
    expect(pitfallStatus([])).toBe('new');
  });

  it('follows the last encounter', () => {
    expect(pitfallStatus([fell, avoided])).toBe('repeated');
    expect(pitfallStatus([avoided, fell])).toBe('improving');
  });

  it('is fixed after two clean avoids in a row', () => {
    expect(pitfallStatus([avoided, avoided, fell])).toBe('fixed');
  });

  it('does not count an avoid found with the thinking routine toward fixed', () => {
    expect(pitfallStatus([avoided, { outcome: 'fixed', helped: true }])).toBe('improving');
  });
});

describe('pickPitfall', () => {
  it('aims at never met pitfalls first, then the most common', () => {
    const pitfalls = [
      { id: 'a', status: 'repeated' as const, share: 0.5 },
      { id: 'b', status: 'new' as const, share: 0.1 },
      { id: 'c', status: 'new' as const, share: 0.3 },
      { id: 'd', status: 'fixed' as const, share: 0.9 },
    ];
    expect(pickPitfall(pitfalls)?.id).toBe('c');
  });

  it('leaves fixed pitfalls alone', () => {
    expect(pickPitfall([{ status: 'fixed' as const, share: 0.4 }])).toBeNull();
  });
});

describe('automaticPitfall', () => {
  it('needs a pitfall', () => {
    expect(automaticPitfall({ mistakeDue: false, pitfall: false })).toBe(false);
  });

  it('always plays a pitfall when no mistake is due', () => {
    expect(automaticPitfall({ mistakeDue: false, pitfall: true }, () => 0.99)).toBe(true);
  });

  it('plays a pitfall about one game in four otherwise', () => {
    expect(automaticPitfall({ mistakeDue: true, pitfall: true }, () => 0.1)).toBe(true);
    expect(automaticPitfall({ mistakeDue: true, pitfall: true }, () => 0.5)).toBe(false);
  });
});
