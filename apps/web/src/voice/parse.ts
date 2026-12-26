import type { Language } from '@sparring/shared';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';

type Token =
  | { kind: 'piece'; piece: PieceSymbol }
  | { kind: 'file'; file: string }
  | { kind: 'rank'; rank: string; loose?: boolean }
  | { kind: 'capture' }
  | { kind: 'castle'; side?: 'short' | 'long' }
  | { kind: 'side'; side: 'short' | 'long' }
  | { kind: 'promote' };

const OWN_PIECES: Record<Language, Record<string, PieceSymbol>> = {
  en: {
    king: 'k',
    kings: 'k',
    queen: 'q',
    queens: 'q',
    rook: 'r',
    rooks: 'r',
    rock: 'r',
    rocks: 'r',
    castle: 'r',
    bishop: 'b',
    bishops: 'b',
    knight: 'n',
    knights: 'n',
    night: 'n',
    nights: 'n',
    horse: 'n',
    pawn: 'p',
    pawns: 'p',
    pond: 'p',
    porn: 'p',
  },
  fr: {
    roi: 'k',
    dame: 'q',
    dames: 'q',
    reine: 'q',
    tour: 'r',
    tours: 'r',
    fou: 'b',
    fous: 'b',
    cavalier: 'n',
    cavaliers: 'n',
    cheval: 'n',
    chevaux: 'n',
    chevalier: 'n',
    chevaliers: 'n',
    pion: 'p',
    pions: 'p',
  },
};

/** Players mix the two languages, whatever the app's is. In French "castle" stays unknown: it may mean castling. */
const PIECES: Record<Language, Record<string, PieceSymbol>> = {
  en: { ...OWN_PIECES.fr, ...OWN_PIECES.en },
  fr: {
    ...Object.fromEntries(Object.entries(OWN_PIECES.en).filter(([word]) => word !== 'castle')),
    ...OWN_PIECES.fr,
  },
};

const FILES: Record<Language, Record<string, string>> = {
  en: {
    alpha: 'a',
    bee: 'b',
    be: 'b',
    bravo: 'b',
    see: 'c',
    sea: 'c',
    charlie: 'c',
    dee: 'd',
    delta: 'd',
    echo: 'e',
    ef: 'f',
    eff: 'f',
    foxtrot: 'f',
    gee: 'g',
    golf: 'g',
    aitch: 'h',
    age: 'h',
    hotel: 'h',
  },
  fr: {
    be: 'b',
    ce: 'c',
    ces: 'c',
    cest: 'c',
    de: 'd',
    des: 'd',
    eu: 'e',
    euh: 'e',
    ef: 'f',
    effe: 'f',
    ge: 'g',
    jai: 'g',
    ache: 'h',
    hache: 'h',
  },
};

const RANKS: Record<Language, Record<string, string>> = {
  en: {
    one: '1',
    won: '1',
    two: '2',
    to: '2',
    too: '2',
    three: '3',
    four: '4',
    for: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    ate: '8',
  },
  fr: {
    un: '1',
    une: '1',
    deux: '2',
    trois: '3',
    quatre: '4',
    cinq: '5',
    six: '6',
    sept: '7',
    cette: '7',
    set: '7',
    huit: '8',
  },
};

/** Rank words that are also ordinary words ("to", "for"): ranks only right after a file. */
const LOOSE_RANKS = new Set(['to', 'too', 'for', 'won', 'ate', 'un', 'une', 'cette', 'set']);
/** File words that are also ordinary words: files only right before a rank. */
const LOOSE_FILES = new Set([
  'be',
  'see',
  'sea',
  'age',
  'ce',
  'ces',
  'cest',
  'de',
  'des',
  'jai',
  'a',
]);

const CAPTURES: Record<Language, Set<string>> = {
  en: new Set(['takes', 'take', 'taking', 'captures', 'capture', 'x']),
  fr: new Set(['prend', 'prends', 'mange', 'manges', 'capture', 'x', 'pran']),
};

const PROMOTES: Record<Language, Set<string>> = {
  en: new Set(['promotes', 'promote', 'promotion', 'promoting', 'equals']),
  fr: new Set(['promotion', 'promeut', 'promu', 'promue', 'egal', 'egale']),
};

/** Words said around a move that change nothing to it. */
const FILLERS: Record<Language, Set<string>> = {
  en: new Set(
    'the my on in at and then i move moves moving play plays goes go please um uh er okay ok so square with'.split(
      ' ',
    ),
  ),
  fr: new Set(
    'le la les l mon ma mes en au aux sur vers dans et puis alors je joue jouer joues va vas aller bouge avance met mets case du ok donc bon ben hum avec'.split(
      ' ',
    ),
  ),
};

function normalise(transcript: string): string[] {
  return transcript
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, '')
    .replace(/o-o-o|0-0-0/g, ' castle long ')
    .replace(/o-o|0-0/g, ' castle short ')
    .replace(/([a-h])\s*x\s*([a-h])(?=\s*[1-8])/g, '$1 x $2')
    .replace(/\b([kqrbn])x([a-h][1-8])\b/g, '$1 x $2')
    .replace(/([a-h])([1-8])/g, ' $1 $2 ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** `unknownAt`: how many tokens came before each word that means nothing here. */
function tokenize(transcript: string, lang: Language): { tokens: Token[]; unknownAt: number[] } {
  const words = normalise(transcript);
  const tokens: Token[] = [];
  const unknownAt: number[] = [];
  words.forEach((word, i) => {
    const previous = tokens.at(-1);
    const next = words[i + 1];
    const nextIsRank = next !== undefined && (/^[1-8]$/.test(next) || next in RANKS[lang]);
    if (lang === 'en' && (word === 'castle' || word === 'castles' || word === 'castling')) {
      if (next && /^(king|kings|short|queen|queens|long)/.test(next)) {
        tokens.push({ kind: 'castle' });
      } else if (previous?.kind === 'piece' || next === undefined || !(next in PIECES.en)) {
        tokens.push({ kind: 'castle' });
      } else tokens.push({ kind: 'piece', piece: 'r' });
      return;
    }
    if (lang === 'fr' && (word === 'roque' || word === 'roquer')) {
      tokens.push({ kind: 'castle' });
      return;
    }
    if (previous?.kind === 'castle') {
      const side = /^(king|kings|short|side|kingside)$/.test(word)
        ? 'short'
        : /^(queen|queens|long|queenside)$/.test(word)
          ? 'long'
          : undefined;
      if (side) {
        if (word !== 'side') previous.side ??= side;
        return;
      }
    }
    if (lang === 'fr' && (word === 'petit' || word === 'grand')) {
      tokens.push({ kind: 'side', side: word === 'petit' ? 'short' : 'long' });
      return;
    }
    if (lang === 'en' && /^(short|long|kingside|queenside)$/.test(word)) {
      tokens.push({ kind: 'side', side: /^(short|kingside)$/.test(word) ? 'short' : 'long' });
      return;
    }
    if (/^[a-h]$/.test(word) && (nextIsRank || !LOOSE_FILES.has(word))) {
      tokens.push({ kind: 'file', file: word });
      return;
    }
    if (word in FILES[lang] && (nextIsRank || !LOOSE_FILES.has(word))) {
      tokens.push({ kind: 'file', file: FILES[lang][word]! });
      return;
    }
    if (/^[1-8]$/.test(word)) {
      tokens.push({ kind: 'rank', rank: word });
      return;
    }
    if (word in RANKS[lang] && (previous?.kind === 'file' || !LOOSE_RANKS.has(word))) {
      tokens.push({ kind: 'rank', rank: RANKS[lang][word]!, loose: LOOSE_RANKS.has(word) });
      return;
    }
    if (word in PIECES[lang]) {
      tokens.push({ kind: 'piece', piece: PIECES[lang][word]! });
      return;
    }
    if (/^[kqrn]$/.test(word)) {
      tokens.push({ kind: 'piece', piece: word as PieceSymbol });
      return;
    }
    if (CAPTURES[lang].has(word)) tokens.push({ kind: 'capture' });
    else if (PROMOTES[lang].has(word)) tokens.push({ kind: 'promote' });
    else if (!FILLERS[lang].has(word) && !LOOSE_RANKS.has(word) && !LOOSE_FILES.has(word)) {
      unknownAt.push(tokens.length);
    }
  });
  return { tokens, unknownAt };
}

interface Spoken {
  castle?: 'short' | 'long' | 'any';
  piece?: PieceSymbol;
  fromFile?: string;
  fromRank?: string;
  /** The origin rank was a word like "to" that may only have been a connector. */
  fromRankLoose?: boolean;
  to?: Square;
  capture: boolean;
  promotion?: PieceSymbol;
  /** A word before the square was not understood: it may have been the piece's name. */
  unclear?: boolean;
}

function read({ tokens, unknownAt }: ReturnType<typeof tokenize>): Spoken | null {
  const spoken: Spoken = { capture: false };
  const castle = tokens.find((t) => t.kind === 'castle');
  if (castle) {
    const side = tokens.find((t) => t.kind === 'side');
    spoken.castle = castle.side ?? (side?.kind === 'side' ? side.side : 'any');
    return spoken;
  }
  const squares: { file: string; rank?: string; loose?: boolean; at: number }[] = [];
  const ranksAlone: string[] = [];
  tokens.forEach((token, i) => {
    if (token.kind === 'file') {
      const next = tokens[i + 1];
      const rank = next?.kind === 'rank' ? next : undefined;
      squares.push({ file: token.file, rank: rank?.rank, loose: rank?.loose, at: i });
    } else if (token.kind === 'rank' && tokens[i - 1]?.kind !== 'file') ranksAlone.push(token.rank);
  });
  const full = squares.filter((s) => s.rank);
  const target = full.at(-1);
  if (!target) return null;
  spoken.to = `${target.file}${target.rank}` as Square;
  const before = tokens.slice(0, target.at);
  const after = tokens.slice(target.at + 2);
  const origin = squares.filter((s) => s.at < target.at).at(-1);
  if (origin) {
    spoken.fromFile = origin.file;
    spoken.fromRank = origin.rank;
    spoken.fromRankLoose = origin.loose;
  } else if (ranksAlone.length && before.some((t) => t.kind === 'rank')) {
    spoken.fromRank = ranksAlone[0];
  }
  const piece = before.find((t) => t.kind === 'piece');
  if (piece?.kind === 'piece') spoken.piece = piece.piece;
  else spoken.unclear = !origin?.rank && unknownAt.some((at) => at <= target.at);
  spoken.capture = before.some((t) => t.kind === 'capture');
  const promoted = after.find((t) => t.kind === 'piece');
  if (promoted?.kind === 'piece' && promoted.piece !== 'k' && promoted.piece !== 'p') {
    spoken.promotion = promoted.piece;
  }
  return spoken;
}

export interface VoiceMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  san: string;
}

const toVoiceMove = (m: Move): VoiceMove => ({
  from: m.from,
  to: m.to,
  promotion: m.promotion,
  san: m.san,
});

export interface VoiceMoves {
  moves: VoiceMove[];
  /** The piece was named, or the origin square or castling said. */
  named: boolean;
  /** A word that may have been the piece's name was not understood: never play on a guess. */
  unclear: boolean;
}

/**
 * The legal moves a spoken phrase can mean, best first. More than one is for the player to choose
 * (two knights, an unspoken promotion piece); none means it was not understood or names an
 * illegal move.
 */
export function parseVoiceMoves(transcript: string, lang: Language, fen: string): VoiceMoves {
  const spoken = read(tokenize(transcript, lang));
  return {
    moves: spoken ? movesFor(spoken, fen) : [],
    named: !!spoken && !!(spoken.castle || spoken.piece || (spoken.fromFile && spoken.fromRank)),
    unclear: !!spoken?.unclear,
  };
}

export const parseVoiceMove = (transcript: string, lang: Language, fen: string) =>
  parseVoiceMoves(transcript, lang, fen).moves;

function movesFor(spoken: Spoken, fen: string): VoiceMove[] {
  let moves;
  try {
    moves = new Chess(fen).moves({ verbose: true });
  } catch {
    // Board-vision boards have no kings, which chess.js refuses.
    return [];
  }

  if (spoken.castle) {
    const castles = moves.filter((m) => m.isKingsideCastle() || m.isQueensideCastle());
    const side = spoken.castle;
    const wanted =
      side === 'any'
        ? castles
        : castles.filter((m) => (side === 'short' ? m.isKingsideCastle() : m.isQueensideCastle()));
    return wanted.map(toVoiceMove);
  }

  const fromSquare = (rank: string | undefined) =>
    moves.filter(
      (m) =>
        m.to === spoken.to &&
        (!spoken.fromFile || m.from[0] === spoken.fromFile) &&
        (!rank || m.from[1] === rank),
    );
  let found = fromSquare(spoken.fromRank);
  if (!found.length && spoken.fromRankLoose) found = fromSquare(undefined);
  if (spoken.piece) found = found.filter((m) => m.piece === spoken.piece);
  else if (!spoken.unclear && (!spoken.fromFile || !spoken.fromRank)) {
    const pawns = found.filter((m) => m.piece === 'p');
    if (pawns.length) found = pawns;
  }
  if (spoken.capture) {
    const captures = found.filter((m) => m.isCapture());
    if (captures.length) found = captures;
  }
  if (spoken.promotion) {
    found = found.filter((m) => !m.promotion || m.promotion === spoken.promotion);
  }
  const order: PieceSymbol[] = ['q', 'r', 'b', 'n'];
  return found
    .sort((a, b) => order.indexOf(a.promotion ?? 'q') - order.indexOf(b.promotion ?? 'q'))
    .map(toVoiceMove);
}

export type VoiceCommand =
  'hint' | 'takeback' | 'repeat' | 'flip' | 'resign' | 'stop' | 'where' | 'position';

const COMMANDS: Record<Language, [VoiceCommand, RegExp][]> = {
  en: [
    ['hint', /^(hint|give me a hint|help)$/],
    ['takeback', /^(take ?back|undo|take it back)$/],
    ['repeat', /^(repeat|say (it|that) again|again)$/],
    ['flip', /^(flip|flip (the )?board|turn (the )?board)$/],
    ['resign', /^(resign|i resign)$/],
    ['stop', /^(stop|stop talking|quiet|be quiet|silence)$/],
    ['position', /^(position|read (the )?position|what is the position)$/],
  ],
  fr: [
    ['hint', /^(indice|un indice|aide)$/],
    ['takeback', /^(reprendre|annuler|reprends|je reprends)$/],
    ['repeat', /^(repete|repeter|redis|tu peux repeter)$/],
    ['flip', /^(tourner|tourne|retourner|retourne|tourner l echiquier|retourne l echiquier)$/],
    ['resign', /^(abandonner|j abandonne|abandon)$/],
    ['stop', /^(stop|arrete|tais toi|silence)$/],
    ['position', /^(position|lis la position|quelle est la position)$/],
  ],
};

const WHERE: Record<Language, RegExp> = {
  en: /^where (?:is|are|s) (?:the )?(.+)$/,
  fr: /^ou (?:est|sont|se trouve(?:nt)?) (.+)$/,
};

/** Whose pieces a "where" question asks about; `any` is both sides. */
export type Whose = 'mine' | 'theirs' | 'white' | 'black' | 'any';

// Words around the piece that say whose it is; "your" is the opponent the player speaks to.
const OWNERS: Record<Language, Record<string, Whose | null>> = {
  en: {
    my: 'mine',
    your: 'theirs',
    his: 'theirs',
    her: 'theirs',
    their: 'theirs',
    opponent: 'theirs',
    opponents: 'theirs',
    white: 'white',
    whites: 'white',
    black: 'black',
    blacks: 'black',
    s: null,
  },
  fr: {
    mon: 'mine',
    ma: 'mine',
    mes: 'mine',
    ton: 'theirs',
    ta: 'theirs',
    tes: 'theirs',
    son: 'theirs',
    sa: 'theirs',
    ses: 'theirs',
    adverse: 'theirs',
    adverses: 'theirs',
    adversaire: 'theirs',
    blanc: 'white',
    blanche: 'white',
    blancs: 'white',
    blanches: 'white',
    noir: 'black',
    noire: 'black',
    noirs: 'black',
    noires: 'black',
    le: null,
    la: null,
    les: null,
    de: null,
    l: null,
  },
};

export type ParsedCommand =
  | { command: Exclude<VoiceCommand, 'where'> }
  | { command: 'where'; piece: PieceSymbol; whose: Whose };

function parseWhere(text: string, lang: Language): ParsedCommand | null {
  const match = WHERE[lang].exec(text);
  if (!match) return null;
  let piece: PieceSymbol | undefined;
  let whose: Whose = 'any';
  for (const word of match[1]!.split(' ')) {
    if (word in PIECES[lang] && !piece) piece = PIECES[lang][word];
    else if (word in OWNERS[lang]) whose = OWNERS[lang][word] ?? whose;
    else return null;
  }
  return piece ? { command: 'where', piece, whose } : null;
}

const plain = (transcript: string) =>
  transcript
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A spoken command, tried before moves so "take back" is never read as a move. */
export function parseVoiceCommand(transcript: string, lang: Language): ParsedCommand | null {
  const text = plain(transcript);
  const where = parseWhere(text, lang);
  if (where) return where;
  for (const [command, pattern] of COMMANDS[lang]) {
    if (pattern.test(text)) return { command } as ParsedCommand;
  }
  return null;
}

const ANSWERS: Record<Language, { yes: RegExp; no: RegExp }> = {
  en: {
    yes: /^(yes|yeah|yep|sure|confirm|i confirm|resign|i resign|yes i resign)$/,
    no: /^(no|nope|cancel|keep playing|continue|don t|do not|no thanks)$/,
  },
  fr: {
    yes: /^(oui|ouais|confirmer|je confirme|abandonner|j abandonne|oui j abandonne)$/,
    no: /^(non|annuler|annule|continuer|je continue|on continue|non merci)$/,
  },
};

/** A yes or a no to a question the screen asked, such as confirming a resignation. */
export function parseVoiceAnswer(transcript: string, lang: Language): 'yes' | 'no' | null {
  const text = plain(transcript);
  if (ANSWERS[lang].yes.test(text)) return 'yes';
  if (ANSWERS[lang].no.test(text)) return 'no';
  return null;
}

const QUESTION: Record<Language, RegExp> = {
  en: /^\s*(?:(?:hey|ok|okay)[\s,]+coach|ask (?:the )?coach|coach|question)(?![\p{L}\p{N}])[\s,.:;!?-]*/iu,
  fr: /^\s*(?:(?:h[eé]|dis)[\s,]+coach|demande(?:r)? au coach|coach|question)(?![\p{L}\p{N}])[\s,.:;!?-]*/iu,
};

/**
 * A question for the coach said to the floating mic ("coach, why not take?"): the question with
 * its case kept, '' when only the prefix was said, null without the prefix.
 */
export function parseVoiceQuestion(transcript: string, lang: Language): string | null {
  const prefix = QUESTION[lang].exec(transcript);
  if (!prefix) return null;
  return capitalize(transcript.slice(prefix[0].length).trim());
}

/** A question said to a field's own mic, which may still start with the prefix. */
export function voiceQuestion(transcript: string, lang: Language): string {
  return parseVoiceQuestion(transcript, lang) ?? capitalize(transcript.trim());
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
