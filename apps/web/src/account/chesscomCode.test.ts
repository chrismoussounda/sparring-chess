import { describe, expect, it } from 'vitest';
import { parseCode } from './chesscomCode.js';

const saved = JSON.stringify({
  username: 'ana',
  view: { code: 'sparring-ABCD', expiresAt: '2026-01-01T10:00:00Z' },
});

describe('parseCode', () => {
  it('keeps a code until it expires', () => {
    expect(parseCode(saved, Date.parse('2026-01-01T09:59:00Z'))?.view.code).toBe('sparring-ABCD');
    expect(parseCode(saved, Date.parse('2026-01-01T10:01:00Z'))).toBeNull();
  });

  it('drops anything else', () => {
    expect(parseCode(null)).toBeNull();
    expect(parseCode('{"username":1}')).toBeNull();
    expect(parseCode('no')).toBeNull();
  });
});
