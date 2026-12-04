import { describe, expect, it } from 'vitest';
import { sentences, speakableText, spokenMove } from './spoken.js';

describe('spokenMove', () => {
  it('says moves as words in English', () => {
    expect(spokenMove('Nxe5+', 'en')).toBe('knight takes e 5, check');
    expect(spokenMove('e4', 'en')).toBe('e 4');
    expect(spokenMove('exd5', 'en')).toBe('e takes d 5');
    expect(spokenMove('Rad1', 'en')).toBe('rook a d 1');
    expect(spokenMove('e8=Q#', 'en')).toBe('e 8 promotes to queen, checkmate');
    expect(spokenMove('O-O', 'en')).toBe('castles kingside');
    expect(spokenMove('O-O-O+', 'en')).toBe('castles queenside, check');
  });

  it('says moves in French from French or English letters', () => {
    expect(spokenMove('Cxe5+', 'fr')).toBe('cavalier prend e 5, échec');
    expect(spokenMove('Nxe5+', 'fr')).toBe('cavalier prend e 5, échec');
    expect(spokenMove('Rg1', 'fr')).toBe('roi g 1');
    expect(spokenMove('Td1', 'fr')).toBe('tour d 1');
    expect(spokenMove('dxe8=D#', 'fr')).toBe('d prend e 8 promotion en dame, échec et mat');
    expect(spokenMove('O-O', 'fr')).toBe('petit roque');
  });

  it('leaves what is not a move untouched', () => {
    expect(spokenMove('hello', 'en')).toBe('hello');
  });
});

describe('speakableText', () => {
  it('turns the moves in coach text into words', () => {
    expect(speakableText('After 12… Nf6, Bxf7+ wins a pawn.', 'en')).toBe(
      'After 12, knight f 6, bishop takes f 7, check, wins a pawn.',
    );
    expect(speakableText('After 1. e4 e5 2. Nf3, the knight attacks.', 'en')).toBe(
      'After 1, e 4, e 5, 2, knight f 3, the knight attacks.',
    );
    expect(speakableText("Your opponent's 3... a6? left the e5 pawn. Why e4?", 'en')).toBe(
      "Your opponent's 3, a 6 left the e 5 pawn. Why e 4?",
    );
    expect(speakableText('You played 9...g6 in the game.', 'en')).toBe(
      'You played 9, g 6 in the game.',
    );
    expect(speakableText('Better was Nf3 (+0.4), not 12. e4 (-1.25).', 'en')).toBe(
      'Better was knight f 3 (+0.4), not 12, e 4 (-1.25).',
    );
    expect(speakableText('Ce coup permet : 10. Ff4 Fe6 11. Cd5 cxd5.', 'fr')).toBe(
      'Ce coup permet : 10, fou f 4, fou e 6, 11, cavalier d 5, c prend d 5.',
    );
    expect(speakableText('Dd4+ ne fait que nulle. Fou f7#.', 'fr')).toBe(
      'dame d 4, échec, ne fait que nulle. Fou f 7, échec et mat.',
    );
    expect(speakableText('Ce coup, Cf3, défend e5.', 'fr')).toBe(
      'Ce coup, cavalier f 3, défend e 5.',
    );
    expect(speakableText('Le roque O-O met le roi à l’abri.', 'fr')).toBe(
      'Le roque petit roque met le roi à l’abri.',
    );
  });

  it('keeps ordinary words and sentence numbers', () => {
    expect(speakableText('Move 3. A calm game.', 'en')).toBe('Move 3. A calm game.');
    expect(speakableText('Cela défend bien.', 'fr')).toBe('Cela défend bien.');
    expect(speakableText('**Fork** on c7', 'en')).toBe('Fork on c 7');
  });
});

describe('sentences', () => {
  it('ends each line as a sentence and skips empty ones', () => {
    expect(sentences(['Solved!', '3 first try', null, '', false, 'Work on forks.'])).toBe(
      'Solved! 3 first try. Work on forks.',
    );
    expect(sentences([])).toBe('');
  });
});
