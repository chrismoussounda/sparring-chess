import { captureFen, START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  parseVoiceAnswer,
  parseVoiceCommand,
  parseVoiceMove,
  parseVoiceQuestion,
  voiceQuestion,
} from './parse.js';

const sans = (transcript: string, lang: 'en' | 'fr', fen = START_FEN) =>
  parseVoiceMove(transcript, lang, fen).map((m) => m.san);

const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const TWO_KNIGHTS = 'k7/8/8/8/8/8/8/1N1N3K w - - 0 1';
const PROMOTE = '8/4P2k/8/8/8/8/8/K7 w - - 0 1';
const CAPTURES = 'rnbqkbnr/ppp1pppp/8/3p4/2P1P3/8/PP1P1PPP/RNBQKBNR w KQkq - 0 3';
const BOTH_CASTLES = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

describe('parseVoiceMove', () => {
  it('reads pawn moves in the forms recognisers give', () => {
    for (const said of [
      'e4',
      'E4',
      'e 4',
      'e four',
      'echo four',
      'pawn e4',
      'pawn to e4',
      'e2 e4',
    ]) {
      expect(sans(said, 'en'), said).toEqual(['e4']);
    }
    for (const said of ['e4', 'e quatre', 'pion e4', 'pion en e4', 'e2 e4']) {
      expect(sans(said, 'fr'), said).toEqual(['e4']);
    }
  });

  it('reads piece moves with their names and common mishearings', () => {
    for (const said of ['knight f3', 'knight to f3', 'night to f3', 'Nf3', 'knight to f three']) {
      expect(sans(said, 'en'), said).toEqual(['Nf3']);
    }
    for (const said of [
      'cavalier f3',
      'cavalier en f3',
      'cavalier f trois',
      'cheval f3',
      'Chevalier F3',
    ]) {
      expect(sans(said, 'fr'), said).toEqual(['Nf3']);
    }
  });

  it('reads piece names of the other language', () => {
    expect(sans('knight f3', 'fr')).toEqual(['Nf3']);
    expect(sans('cavalier f3', 'en')).toEqual(['Nf3']);
    expect(sans('chevalier f3', 'en')).toEqual(['Nf3']);
    expect(sans('bishop b5', 'fr', ITALIAN)).toEqual(['Bb5']);
  });

  it('reads "to" and "for" as ranks only right after a file', () => {
    expect(sans('knight to c3', 'en')).toEqual(['Nc3']);
    expect(sans('d to', 'en', '8/8/8/8/8/8/3P4/K6k b - - 0 1')).toEqual([]);
    expect(sans('a for', 'en')).toEqual(['a4']);
  });

  it('reads captures, and pawn captures by their file', () => {
    expect(sans('e takes d5', 'en', CAPTURES)).toEqual(['exd5']);
    expect(sans('c takes d5', 'en', CAPTURES)).toEqual(['cxd5']);
    expect(sans('takes d5', 'en', CAPTURES).sort()).toEqual(['cxd5', 'exd5']);
    expect(sans('e prend d5', 'fr', CAPTURES)).toEqual(['exd5']);
    expect(sans('exd5', 'fr', CAPTURES)).toEqual(['exd5']);
  });

  it('offers a choice when two pieces can go to the square, and reads disambiguation', () => {
    expect(sans('knight c3', 'en', TWO_KNIGHTS)).toEqual(['Nbc3', 'Ndc3']);
    expect(sans('knight b c3', 'en', TWO_KNIGHTS)).toEqual(['Nbc3']);
    expect(sans('knight d to c3', 'en', TWO_KNIGHTS)).toEqual(['Ndc3']);
    expect(sans('cavalier d c3', 'fr', TWO_KNIGHTS)).toEqual(['Ndc3']);
    expect(sans('knight b1 c3', 'en', TWO_KNIGHTS)).toEqual(['Nbc3']);
  });

  it('reads castling', () => {
    for (const said of [
      'castle',
      'castles',
      'castle kingside',
      'castles short',
      'short castle',
      'O-O',
    ]) {
      expect(sans(said, 'en', ITALIAN), said).toEqual(['O-O']);
    }
    for (const said of ['roque', 'petit roque'])
      expect(sans(said, 'fr', ITALIAN), said).toEqual(['O-O']);
    expect(sans('castle queenside', 'en', BOTH_CASTLES)).toEqual(['O-O-O']);
    expect(sans('long castle', 'en', BOTH_CASTLES)).toEqual(['O-O-O']);
    expect(sans('grand roque', 'fr', BOTH_CASTLES)).toEqual(['O-O-O']);
    expect(sans('castle', 'en', BOTH_CASTLES)).toEqual(['O-O', 'O-O-O']);
    expect(sans('castle', 'en', START_FEN)).toEqual([]);
  });

  it('reads the promotion piece, and offers all four when it was not said', () => {
    expect(sans('e8 queen', 'en', PROMOTE)).toEqual(['e8=Q']);
    expect(sans('e8 promotes to knight', 'en', PROMOTE)).toEqual(['e8=N']);
    expect(sans('e8 dame', 'fr', PROMOTE)).toEqual(['e8=Q']);
    expect(sans('e8 promotion tour', 'fr', PROMOTE)).toEqual(['e8=R']);
    expect(sans('e8', 'en', PROMOTE)).toEqual(['e8=Q', 'e8=R', 'e8=B', 'e8=N']);
  });

  it('finds nothing for illegal moves and noise', () => {
    expect(sans('e5', 'en')).toEqual([]);
    expect(sans('queen h5', 'en')).toEqual([]);
    expect(sans('hello there', 'en')).toEqual([]);
    expect(sans('', 'fr')).toEqual([]);
  });

  it('lets a piece move when no pawn can reach the square', () => {
    expect(sans('f3', 'en', '4k3/8/8/8/8/8/8/4K1N1 w - - 0 1')).toEqual(['Nf3']);
  });

  it('finds nothing on a board without kings', () => {
    expect(parseVoiceMove('knight f3', 'en', captureFen('n', 'g1', ['d5']))).toEqual([]);
  });
});

describe('parseVoiceCommand', () => {
  it('reads the commands in both languages', () => {
    expect(parseVoiceCommand('Hint', 'en')).toEqual({ command: 'hint' });
    expect(parseVoiceCommand('take back', 'en')).toEqual({ command: 'takeback' });
    expect(parseVoiceCommand('Flip the board.', 'en')).toEqual({ command: 'flip' });
    expect(parseVoiceCommand('indice', 'fr')).toEqual({ command: 'hint' });
    expect(parseVoiceCommand('Répète', 'fr')).toEqual({ command: 'repeat' });
    expect(parseVoiceCommand("j'abandonne", 'fr')).toEqual({ command: 'resign' });
    expect(parseVoiceCommand('tais-toi', 'fr')).toEqual({ command: 'stop' });
  });

  it('reads where-is questions with the piece and whose it is', () => {
    const where = (text: string, lang: 'en' | 'fr') => {
      const parsed = parseVoiceCommand(text, lang);
      return parsed?.command === 'where' ? [parsed.piece, parsed.whose] : parsed;
    };
    expect(where('where is my queen', 'en')).toEqual(['q', 'mine']);
    expect(where("Where's my king?", 'en')).toEqual(['k', 'mine']);
    expect(where('where are the knights?', 'en')).toEqual(['n', 'any']);
    expect(where("where are my opponent's rooks", 'en')).toEqual(['r', 'theirs']);
    expect(where('where is your bishop', 'en')).toEqual(['b', 'theirs']);
    expect(where('Where is the white queen?', 'en')).toEqual(['q', 'white']);
    expect(where("where are black's pawns", 'en')).toEqual(['p', 'black']);
    expect(where('Où est ma dame ?', 'fr')).toEqual(['q', 'mine']);
    expect(where('où sont mes tours', 'fr')).toEqual(['r', 'mine']);
    expect(where('où sont les fous', 'fr')).toEqual(['b', 'any']);
    expect(where('où est la dame adverse', 'fr')).toEqual(['q', 'theirs']);
    expect(where('Où est la dame de l’adversaire ?', 'fr')).toEqual(['q', 'theirs']);
    expect(where('où est ton cavalier', 'fr')).toEqual(['n', 'theirs']);
    expect(where('où sont les pions noirs', 'fr')).toEqual(['p', 'black']);
    expect(where('où se trouve le roi blanc', 'fr')).toEqual(['k', 'white']);
  });

  it('reads position requests', () => {
    expect(parseVoiceCommand('Position', 'en')).toEqual({ command: 'position' });
    expect(parseVoiceCommand('read the position', 'en')).toEqual({ command: 'position' });
    expect(parseVoiceCommand('Quelle est la position ?', 'fr')).toEqual({ command: 'position' });
  });

  it('leaves moves and unknown phrases alone', () => {
    expect(parseVoiceCommand('knight f3', 'en')).toBeNull();
    expect(parseVoiceCommand('where is the bathroom', 'en')).toBeNull();
    expect(parseVoiceCommand('where is my queen going', 'en')).toBeNull();
    expect(parseVoiceCommand('où est le problème', 'fr')).toBeNull();
  });
});

describe('parseVoiceAnswer', () => {
  it('reads a yes or a no in both languages', () => {
    expect(parseVoiceAnswer('Yes.', 'en')).toBe('yes');
    expect(parseVoiceAnswer('I resign', 'en')).toBe('yes');
    expect(parseVoiceAnswer('keep playing', 'en')).toBe('no');
    expect(parseVoiceAnswer("Don't", 'en')).toBe('no');
    expect(parseVoiceAnswer('Oui', 'fr')).toBe('yes');
    expect(parseVoiceAnswer("J'abandonne", 'fr')).toBe('yes');
    expect(parseVoiceAnswer('Non merci', 'fr')).toBe('no');
  });

  it('ignores anything else', () => {
    expect(parseVoiceAnswer('e4', 'en')).toBeNull();
    expect(parseVoiceAnswer('yes', 'fr')).toBeNull();
  });
});

describe('parseVoiceQuestion', () => {
  it('takes the question after the prefix, keeping its case', () => {
    expect(parseVoiceQuestion('coach, why not take on e5 with the Knight?', 'en')).toBe(
      'Why not take on e5 with the Knight?',
    );
    expect(parseVoiceQuestion('Hey coach what is the plan', 'en')).toBe('What is the plan');
    expect(parseVoiceQuestion('ask the coach is my king safe', 'en')).toBe('Is my king safe');
    expect(parseVoiceQuestion('Question: what now?', 'en')).toBe('What now?');
    expect(parseVoiceQuestion('coach pourquoi pas le Cavalier ?', 'fr')).toBe(
      'Pourquoi pas le Cavalier ?',
    );
    expect(parseVoiceQuestion('Demande au coach quel est le plan', 'fr')).toBe('Quel est le plan');
    expect(parseVoiceQuestion('hé coach, et maintenant ?', 'fr')).toBe('Et maintenant ?');
  });

  it('gives an empty question for the prefix alone', () => {
    expect(parseVoiceQuestion('Coach', 'en')).toBe('');
    expect(parseVoiceQuestion('hey coach.', 'en')).toBe('');
    expect(parseVoiceQuestion('coach', 'fr')).toBe('');
  });

  it('ignores speech without the prefix', () => {
    expect(parseVoiceQuestion('knight f3', 'en')).toBeNull();
    expect(parseVoiceQuestion('coaches are great', 'en')).toBeNull();
    expect(parseVoiceQuestion('what is the plan coach', 'en')).toBeNull();
    expect(parseVoiceQuestion('cavalier f3', 'fr')).toBeNull();
    expect(parseVoiceQuestion('questionnaire', 'fr')).toBeNull();
  });

  it('takes a field question with or without the prefix', () => {
    expect(voiceQuestion('why not castle', 'en')).toBe('Why not castle');
    expect(voiceQuestion('coach why not castle', 'en')).toBe('Why not castle');
    expect(voiceQuestion('  et le roi ?', 'fr')).toBe('Et le roi ?');
  });
});
