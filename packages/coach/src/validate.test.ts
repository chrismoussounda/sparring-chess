import { describe, expect, it } from 'vitest';
import { englishSan, extractMoves, localSan, numberedLine } from './san.js';
import { stripInventedMoves, validateMoves } from './validate.js';

describe('SAN helpers', () => {
  it('translates piece letters to French and back', () => {
    expect(localSan('Nxf7+', 'fr')).toBe('Cxf7+');
    expect(localSan('O-O', 'fr')).toBe('O-O');
    expect(localSan('e8=Q#', 'fr')).toBe('e8=D#');
    expect(englishSan('Cxf7+', 'fr')).toBe('Nxf7+');
    expect(englishSan('Rxe2', 'fr')).toBe('Kxe2');
    expect(englishSan('e8=D', 'fr')).toBe('e8=Q');
  });

  it('numbers a line from the position', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(numberedLine(fen, ['Nf3', 'Nc6', 'Bb5'], 'en')).toBe('2. Nf3 Nc6 3. Bb5');
    const black = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(numberedLine(black, ['Nc6', 'Bb5'], 'fr')).toBe('2... Cc6 3. Fb5');
  });

  it('finds moves but not bare squares', () => {
    expect(
      extractMoves('After Nf3 the pawn on e4 falls; exd5 and O-O-O, then e8=Q+ or g7#.', 'en'),
    ).toEqual(['Nf3', 'exd5', 'O-O-O', 'e8=Q+', 'g7#']);
    expect(extractMoves('Le Cf3 attaque la case e5, puis Dxh7#.', 'fr')).toEqual(['Cf3', 'Dxh7#']);
  });
});

describe('validateMoves', () => {
  const allowed = ['Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6+'];

  it('accepts moves from the given lines', () => {
    expect(
      validateMoves(
        'Nf3 develops, and after Nc6 Bb5 pins nothing yet. Bxc6 gives up the bishop.',
        allowed,
        'en',
      ).ok,
    ).toBe(true);
    expect(validateMoves('Cf3 développe une pièce, puis Fb5.', allowed, 'fr').ok).toBe(true);
  });

  it('rejects invented moves and strips their sentences', () => {
    const text = 'Nf3 is natural. Ng5 would attack f7. Keep developing.';
    const result = validateMoves(text, allowed, 'en');
    expect(result).toEqual({ ok: false, invented: ['Ng5'] });
    expect(stripInventedMoves(text, result.invented)).toBe('Nf3 is natural. Keep developing.');
  });

  it('keeps move numbers inside a sentence', () => {
    expect(stripInventedMoves('Play 12. Nf3 here. Then 13. Qh5 wins.', ['Qh5'])).toBe(
      'Play 12. Nf3 here.',
    );
  });
});
