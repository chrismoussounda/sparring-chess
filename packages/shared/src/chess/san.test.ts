import { describe, expect, it } from 'vitest';
import { englishSan, localSan } from './san.js';

describe('localSan', () => {
  it('translates piece letters to French and back', () => {
    expect(localSan('Nxf7+', 'fr')).toBe('Cxf7+');
    expect(localSan('O-O', 'fr')).toBe('O-O');
    expect(localSan('e8=Q#', 'fr')).toBe('e8=D#');
    expect(englishSan('Cxf7+', 'fr')).toBe('Nxf7+');
    expect(englishSan('Rxe2', 'fr')).toBe('Kxe2');
    expect(englishSan('e8=D', 'fr')).toBe('e8=Q');
  });
});
