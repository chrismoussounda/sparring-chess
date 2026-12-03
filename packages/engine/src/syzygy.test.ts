import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { syzygyOptions } from './syzygy.js';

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
