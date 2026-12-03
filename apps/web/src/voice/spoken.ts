import type { Language } from '@sparring/shared';

type PieceLetter = 'K' | 'Q' | 'R' | 'B' | 'N';

const PIECE_NAMES: Record<Language, Record<PieceLetter, string>> = {
  en: { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' },
  fr: { K: 'roi', Q: 'dame', R: 'tour', B: 'fou', N: 'cavalier' },
};

const FRENCH_LETTERS: Record<string, PieceLetter> = { R: 'K', D: 'Q', T: 'R', F: 'B', C: 'N' };

const WORDS = {
  en: {
    takes: 'takes',
    promotes: (piece: string) => `promotes to ${piece}`,
    check: 'check',
    mate: 'checkmate',
    short: 'castles kingside',
    long: 'castles queenside',
  },
  fr: {
    takes: 'prend',
    promotes: (piece: string) => `promotion en ${piece}`,
    check: 'échec',
    mate: 'échec et mat',
    short: 'petit roque',
    long: 'grand roque',
  },
};

/** Squares are spaced out ("e 4") so speech engines read a letter and a number, not a word. */
const square = (sq: string) => `${sq[0]} ${sq[1]}`;

function pieceLetter(letter: string | undefined, lang: Language): PieceLetter | undefined {
  if (!letter) return undefined;
  if (lang === 'fr' && letter in FRENCH_LETTERS) return FRENCH_LETTERS[letter];
  return 'KQRBN'.includes(letter) ? (letter as PieceLetter) : undefined;
}

const SAN_PATTERN = {
  en: /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?([+#])?$/,
  fr: /^([RDTFC])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([DTFC]))?([+#])?$/,
};

/**
 * A move as words for speech synthesis: "Nxe5+" is "knight takes e 5, check", "Cxe5+" in French
 * text is "cavalier prend e 5, échec". `san` may use either language's piece letters for `lang`.
 */
export function spokenMove(san: string, lang: Language): string {
  const words = WORDS[lang];
  const suffix = (mark: string | undefined) =>
    mark === '#' ? `, ${words.mate}` : mark === '+' ? `, ${words.check}` : '';
  const castle = /^([O0])-\1(-\1)?([+#])?$/.exec(san);
  if (castle) return (castle[2] ? words.long : words.short) + suffix(castle[3]);

  const match = SAN_PATTERN[lang].exec(san) ?? (lang === 'fr' ? SAN_PATTERN.en.exec(san) : null);
  if (!match) return san;
  const [, piece, file, rank, capture, to, promotion, mark] = match;
  const letter = pieceLetter(piece, lang) ?? (piece as PieceLetter | undefined);
  const parts: string[] = [];
  if (letter) parts.push(PIECE_NAMES[lang][letter]);
  if (file || rank) parts.push([file, rank].filter(Boolean).join(' '));
  if (capture) parts.push(words.takes);
  parts.push(square(to!));
  const promoted = pieceLetter(promotion, lang) ?? (promotion as PieceLetter | undefined);
  if (promoted) parts.push(words.promotes(PIECE_NAMES[lang][promoted]));
  return parts.join(' ') + suffix(mark);
}

const TEXT_SAN = {
  en: /(?<![\w-])(?:[O0]-[O0](?:-[O0])?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?(?![\w-])/g,
  fr: /(?<![\p{L}\d-])(?:[O0]-[O0](?:-[O0])?|[RDTFCKQBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[DTFCQRBN])?)[+#]?(?![\p{L}\d-])/gu,
};

const NEXT_MOVE = /^ +(?:[O0]-[O0]|[KQRBNDTFC]?[a-h]?[1-8]?x?[a-h][1-8])(?![\p{L}\d-])/u;

const MOVE_BEFORE =
  /(?:^|\s)(?:[O0]-[O0](?:-[O0])?|[KQRBNDTFC]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBNDTFC])?)[+#!?]*$/;

/**
 * Coach text ready for speech: moves become words and move numbers lose their dots ("12… Nf6"
 * would otherwise be read as "twelve dot dot dot"), with a pause before them so "e5 2. Nf3" is
 * not read as "e five two".
 */
export function speakableText(text: string, lang: Language): string {
  return (
    text
      .replace(
        /(\s*)\b(\d+)\s*(?:\.{3}|…|\.)(?=\s*(?:[KQRBNDTFC]x?[a-h]|[a-h][1-8x]|[O0]-[O0]))/g,
        (_, space: string, number: string, offset: number, all: string) =>
          `${MOVE_BEFORE.test(all.slice(0, offset)) ? ',' : ''}${space}${number},`,
      )
      // "3... a6? left the pawn": the annotation would be read as a question.
      .replace(/([a-h][1-8](?:=[A-Z])?[+#]?)[?!]{1,2}(?= +[\p{Ll}\d])/gu, '$1')
      .replace(TEXT_SAN[lang], (san: string, offset: number, all: string) => {
        const words = spokenMove(san, lang);
        const rest = all.slice(offset + san.length);
        // Without a pause, "Qd4+ only draws" runs "check" into the next word and "Bf4 d5" sounds
        // like one move.
        return (/[+#]$/.test(san) && /^ +[\p{L}\d]/u.test(rest)) || NEXT_MOVE.test(rest)
          ? `${words},`
          : words;
      })
      .replace(/\*\*|__|`/g, '')
  );
}

/** Lines shown apart on screen joined into one text to read, each ending as a sentence. */
export function sentences(parts: readonly (string | null | undefined | false)[]): string {
  return parts
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .map((part) => (/[.!?…:]$/.test(part) ? part : `${part}.`))
    .join(' ');
}
