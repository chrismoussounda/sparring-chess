import { describe, expect, it } from 'vitest';
import { boardBackground, boardTheme, pieceCss, pieceSet } from './themes.js';

describe('themes', () => {
  it('falls back to the defaults for unknown names', () => {
    expect(boardTheme('neon')).toBe('brown');
    expect(boardTheme('blue')).toBe('blue');
    expect(boardTheme('walnut')).toBe('walnut');
    expect(boardTheme('toString')).toBe('brown');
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

  it('sizes the squares to the part of the board shown', () => {
    expect(boardBackground('brown')).toBe(
      'repeating-conic-gradient(#b58863 0 25%, #f0d9b5 0 50%) 0 0 / 25% 25%',
    );
    expect(boardBackground('brown', 2, 1)).toContain('0 0 / 100% 200%');
    expect(boardBackground('walnut')).toBe('url(/board/walnut.jpg) 0 0 / 100% 100%');
    expect(boardBackground('walnut', 8, 2)).toBe('url(/board/walnut.jpg) 0 0 / 100% 400%');
  });
});
