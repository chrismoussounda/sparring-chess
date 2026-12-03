import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syzygyCovers, syzygyOptions } from './syzygy.js';

describe('syzygyOptions', () => {
  it('points Stockfish at a folder holding tablebase files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'syzygy-'));
    writeFileSync(join(dir, 'KQvK.rtbw'), '');
    expect(syzygyOptions(dir)).toEqual({ SyzygyPath: dir });
  });

  it('leaves the option out when the folder is missing or empty', () => {
    const dir = mkdtempSync(join(tmpdir(), 'syzygy-'));
    mkdirSync(join(dir, 'empty'));
    expect(syzygyOptions(undefined)).toEqual({});
    expect(syzygyOptions(join(dir, 'missing'))).toEqual({});
    expect(syzygyOptions(join(dir, 'empty'))).toEqual({});
  });
});

describe('syzygyCovers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'syzygy-'));
  writeFileSync(join(dir, 'KQRvKR.rtbw'), '');

  it('finds the table for the material whichever side holds more', () => {
    expect(syzygyCovers(dir, '3rk3/8/8/8/8/8/1Q6/4K2R w - - 0 1')).toBe(true);
    expect(syzygyCovers(dir, '3RK3/8/8/8/8/8/1q6/4k2r b - - 0 1')).toBe(true);
    expect(syzygyCovers(dir, '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toBe(true);
  });

  it('refuses positions without a table or with castling rights', () => {
    expect(syzygyCovers(dir, '4k3/8/8/8/8/8/1Q6/4K2R w - - 0 1')).toBe(false);
    expect(syzygyCovers(dir, '3rk3/8/8/8/8/8/1Q6/4K2R w K - 0 1')).toBe(false);
  });
});
