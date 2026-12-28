import {
  BROKEN_PRINCIPLES,
  CAMP_PRINCIPLE_TEXTS,
  STRUCTURE_TEXTS,
  type CampPrinciple,
  type CampVerdict,
  type StructureId,
} from './camp.js';
import { localSan } from './chess/san.js';
import type { Language } from './i18n.js';

export type PieceLetter = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface PieceOn {
  piece: PieceLetter;
  square: string;
}

const PIECES: Record<Language, Record<PieceLetter, string>> = {
  en: { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' },
  fr: { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' },
};

function list(lang: Language, items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  const and = lang === 'fr' ? ' et ' : ' and ';
  return `${items.slice(0, -1).join(', ')}${and}${items.at(-1)}`;
}

const phrases = (lang: Language, principles: readonly CampPrinciple[], broken: boolean) =>
  principles
    .filter((p) => BROKEN_PRINCIPLES.has(p) === broken)
    .map((p) => CAMP_PRINCIPLE_TEXTS[p][lang]);

const piecesOn = (lang: Language, pieces: readonly PieceOn[]) =>
  list(
    lang,
    pieces.map((p) => `${PIECES[lang][p.piece]} ${p.square}`),
  );

const FR_YOUR: Record<PieceLetter, string> = {
  p: 'ton pion',
  n: 'ton cavalier',
  b: 'ton fou',
  r: 'ta tour',
  q: 'ta dame',
  k: 'ton roi',
};

/** "your pawn e4 and bishop c4", "ton pion e4 et ton fou c4" */
const yourPieces = (lang: Language, pieces: readonly PieceOn[]) =>
  lang === 'fr'
    ? list(
        lang,
        pieces.map((p) => `${FR_YOUR[p.piece]} ${p.square}`),
      )
    : `your ${piecesOn(lang, pieces)}`;

export function judgedText(
  lang: Language,
  move: {
    san: string;
    verdict: CampVerdict;
    principles: readonly CampPrinciple[];
    best: string | null;
    /** The player's pieces left attacked and unsafe after the move. */
    exposed?: readonly PieceOn[];
  },
): string {
  const good = list(lang, phrases(lang, move.principles, false));
  const bad = list(lang, phrases(lang, move.principles, true));
  const fr = lang === 'fr';
  const san = localSan(move.san, lang);
  if (move.san.endsWith('#')) {
    return fr ? `${san} : échec et mat.` : `${san} is checkmate.`;
  }
  const exposed = move.exposed?.length
    ? fr
      ? ` Il laisse ${yourPieces(lang, move.exposed)} en prise.`
      : ` It leaves ${yourPieces(lang, move.exposed)} en prise.`
    : '';
  const other = move.best && move.best !== move.san ? localSan(move.best, lang) : null;
  switch (move.verdict) {
    case 'logical': {
      const why = good
        ? `${san} ${good}.`
        : fr
          ? `${san} tient la position.`
          : `${san} holds the position.`;
      if (!other) return why;
      return fr
        ? `${why} Le moteur préfère ${other}, mais ton coup est logique.`
        : `${why} The engine prefers ${other}, but your move makes sense.`;
    }
    case 'loose':
      return fr
        ? `${san} tient l’équilibre ici, mais il ${bad} : à éviter en général.`
        : `${san} holds here, but it ${bad}: usually something to avoid.`;
    case 'inaccurate':
      return (
        (fr
          ? `${san}${good ? ` ${good}, mais` : ''} laisse filer une partie de l’avantage${other ? ` : ${other} était plus précis` : ''}.`
          : `${san}${good ? ` ${good}, but it` : ''} gives away some of your edge${other ? `: ${other} was more precise` : ''}.`) +
        exposed
      );
    case 'mistake':
      return (
        (fr
          ? `${san} est une erreur${bad ? ` : il ${bad}` : ''}${other ? `. Le coup était ${other}` : ''}.`
          : `${san} is a mistake${bad ? `: it ${bad}` : ''}${other ? `. The move was ${other}` : ''}.`) +
        exposed
      );
  }
}

export function replyText(
  lang: Language,
  move: {
    san: string;
    principles: readonly CampPrinciple[];
    /** The player's pieces the moved piece now attacks. */
    attacks: readonly PieceOn[];
    /** The pawn structure, when this move created it. */
    structure: StructureId | null;
  },
): string {
  const fr = lang === 'fr';
  const san = localSan(move.san, lang);
  const good = list(lang, phrases(lang, move.principles, false));
  const parts = [
    good
      ? fr
        ? `L’adversaire joue ${san} : il ${good}.`
        : `Your opponent plays ${san}: it ${good}.`
      : fr
        ? `L’adversaire joue ${san}.`
        : `Your opponent plays ${san}.`,
  ];
  if (move.attacks.length) {
    parts.push(
      fr
        ? `Il attaque ${yourPieces(lang, move.attacks)}.`
        : `It attacks ${yourPieces(lang, move.attacks)}.`,
    );
  }
  if (move.structure) {
    const name = STRUCTURE_TEXTS[move.structure][lang].name;
    parts.push(fr ? `La structure devient : ${name}.` : `The structure is now: ${name}.`);
  }
  return parts.join(' ');
}

const PLAN_MOVE =
  /(\.{3})?(?<![\w–]|\b(?:on|at|via|to|the) )([KQRBN]?)([a-h]?)[1-8]?(x?)([a-h][1-8](?:–[a-h][1-8])*)/g;
const PLAN_ROUTE =
  /\b(knight|bishop|rook|queen) (?:on|via|to) ([a-h][1-8](?:(?: and| to| via)+ [a-h][1-8])*)/g;
const PIECE_WORDS: Record<string, string> = { knight: 'N', bishop: 'B', rook: 'R', queen: 'Q' };

/**
 * Whether an English plan text asks its side for this move. The texts write Black's moves with
 * dots (...h6) and White's without, or name a piece and its squares (a knight via e7 to g6); any
 * other bare square after a preposition is a place, not a pawn move.
 */
export function planNames(
  plan: string,
  color: 'white' | 'black',
  { san, from, to }: { san: string; from: string; to: string },
): boolean {
  const piece = /^[KQRBNO]/.exec(san)?.[0] ?? '';
  const takes = san.includes('x');
  const written = [...plan.matchAll(PLAN_MOVE)].some(([, dots, letter, file, x, route]) => {
    const squares = route!.split('–');
    return (
      !!dots === (color === 'black') &&
      letter === piece &&
      squares.includes(to) &&
      (!file || to !== squares[0] || file === from[0]) &&
      (piece ? !x || takes : !!x === takes)
    );
  });
  return (
    written ||
    [...plan.matchAll(PLAN_ROUTE)].some(
      ([, word, squares]) => PIECE_WORDS[word!] === piece && squares!.split(' ').includes(to),
    )
  );
}

export interface BriefInput {
  structure: { id: StructureId; mine: boolean } | null;
  undeveloped: readonly PieceOn[];
  kingInCentre: boolean;
  /** Pawn breaks, in SAN. */
  breaks: readonly string[];
  /** The player's pieces under attack and not safe. */
  hanging: readonly PieceOn[];
}

/** What the position asks for, without naming the move to play. */
export function briefLines(lang: Language, input: BriefInput): string[] {
  const fr = lang === 'fr';
  const lines: string[] = [];
  if (input.hanging.length) {
    lines.push(
      fr
        ? `D’abord la sécurité : l’adversaire attaque ${yourPieces(lang, input.hanging)}.`
        : `Safety first: ${yourPieces(lang, input.hanging)} ${input.hanging.length > 1 ? 'are' : 'is'} under attack.`,
    );
  }
  if (input.structure) {
    const text = STRUCTURE_TEXTS[input.structure.id][lang];
    const plan = input.structure.mine ? text.owner : text.other;
    lines.push(`${text.name}. ${plan}`);
  }
  if (input.undeveloped.length) {
    lines.push(
      fr
        ? `Encore à la maison : ${piecesOn(lang, input.undeveloped)}.`
        : `Still at home: ${piecesOn(lang, input.undeveloped)}.`,
    );
  }
  if (input.kingInCentre) {
    lines.push(
      fr
        ? 'Ton roi est encore au centre : pense au roque.'
        : 'Your king is still in the centre: think about castling.',
    );
  }
  if (input.breaks.length) {
    lines.push(
      fr
        ? `Ruptures possibles : ${list(
            lang,
            input.breaks.map((b) => localSan(b, lang)),
          )}.`
        : `Pawn breaks you could play: ${list(
            lang,
            input.breaks.map((b) => localSan(b, lang)),
          )}.`,
    );
  }
  return lines;
}
