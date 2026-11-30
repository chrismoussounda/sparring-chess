import { describe, expect, it } from 'vitest';
import { boardTheme, pieceCss, pieceSet } from './themes.js';

describe('themes', () => {
  it('falls back to the defaults for unknown names', () => {
    expect(boardTheme('neon')).toBe('brown');
    expect(boardTheme('blue')).toBe('blue');
    expect(pieceSet('comic')).toBe('cburnett');
    expect(pieceSet('merida')).toBe('merida');
  });

  it('skins all twelve pieces for a served set and none for the bundled one', () => {
    const css = pieceCss('merida');
    expect(css.split('\n')).toHaveLength(12);
    expect(css).toContain(
      '.cg-wrap piece.knight.black{background-image:url(/piece/merida/bN.svg)}',
    );
    expect(pieceCss('cburnett')).toBe('');
  });
});
