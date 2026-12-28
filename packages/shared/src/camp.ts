import type { Language } from './i18n.js';
import { WIN_DROP } from './eval/classify.js';

export const STRUCTURES = [
  'iqp',
  'hanging-pawns',
  'carlsbad',
  'advance-chain',
  'closed-centre',
  'slav',
  'qgd',
  'london',
  'big-centre',
] as const;
export type StructureId = (typeof STRUCTURES)[number];

export const CAMP_PRINCIPLES = [
  'develops',
  'castles',
  'centre-pawn',
  'contests-centre',
  'pawn-break',
  'rook-open-file',
  'same-piece-twice',
  'early-queen',
  'knight-rim',
  'king-walk',
  'weakens-king',
  'creates-isolated',
  'creates-doubled',
  'flank-pawn',
] as const;
export type CampPrinciple = (typeof CAMP_PRINCIPLES)[number];

/** The principles a move breaks; the others are ones it follows. */
export const BROKEN_PRINCIPLES: ReadonlySet<CampPrinciple> = new Set([
  'same-piece-twice',
  'early-queen',
  'knight-rim',
  'king-walk',
  'weakens-king',
  'creates-isolated',
  'creates-doubled',
  'flank-pawn',
]);

export const CAMP_VERDICTS = ['logical', 'loose', 'inaccurate', 'mistake'] as const;
export type CampVerdict = (typeof CAMP_VERDICTS)[number];

/**
 * Win-percentage points a move may lose and still count as sound: about half a pawn below 1600,
 * a third of a pawn above, near equality.
 */
export function campTolerance(rating: number): number {
  return rating < 1600 ? 5 : 3;
}

/**
 * A move is judged by its logic first: within the tolerance it is sound even when the engine
 * prefers another move, and it only counts as loose when it breaks a principle.
 */
export function judgeCampMove(input: {
  principles: readonly CampPrinciple[];
  /** Win-percentage points the move loses against the engine's best, never negative. */
  drop: number;
  rating: number;
}): CampVerdict {
  if (input.drop >= WIN_DROP.mistake) return 'mistake';
  if (input.drop > campTolerance(input.rating)) return 'inaccurate';
  return input.principles.some((p) => BROKEN_PRINCIPLES.has(p)) ? 'loose' : 'logical';
}

/** A structure either colour can own (see `structureOf`) names no square in its plans. */
export interface StructureText {
  name: string;
  /** The plan for the side the structure belongs to. */
  owner: string;
  /** The plan for the other side. */
  other: string;
}

// Checked against Wikipedia (Pawn structure, Minority attack, London System), which follows Soltis.
export const STRUCTURE_TEXTS: Record<StructureId, Record<Language, StructureText>> = {
  iqp: {
    en: {
      name: 'Isolated queen’s pawn',
      owner:
        'The lone d-pawn gives you space and open lines. Keep the pieces active, aim at the king (bishop and queen lined up against it, a rook lift) and push the pawn when it opens the game. Avoid trades: in an endgame the pawn is only a weakness.',
      other:
        'Blockade the square in front of the pawn with a knight, trade pieces, then win the pawn in the endgame.',
    },
    fr: {
      name: 'Pion dame isolé',
      owner:
        'Le pion d isolé te donne de l’espace et des lignes ouvertes. Garde tes pièces actives, vise le roi (fou et dame alignés contre lui, une tour qui monte) et pousse le pion quand ça ouvre le jeu. Évite les échanges : en finale, le pion n’est plus qu’une faiblesse.',
      other:
        'Bloque la case devant le pion avec un cavalier, échange des pièces, puis gagne le pion en finale.',
    },
  },
  'hanging-pawns': {
    en: {
      name: 'Hanging pawns',
      owner:
        'Your c- and d-pawns side by side hold the centre. Keep them together and push one at the right moment to open lines; once one advances, the square behind it becomes weak.',
      other:
        'Press them with rooks on the c- and d-files and pawn levers to force one forward, then blockade it and attack the one left behind.',
    },
    fr: {
      name: 'Pions pendants',
      owner:
        'Tes pions c et d côte à côte tiennent le centre. Garde-les ensemble et pousses-en un au bon moment pour ouvrir des lignes ; dès qu’un avance, la case derrière lui devient faible.',
      other:
        'Mets la pression avec les tours sur les colonnes c et d et des leviers de pions pour forcer l’un à avancer, puis bloque-le et attaque celui resté derrière.',
    },
  },
  carlsbad: {
    en: {
      name: 'Carlsbad',
      owner:
        'The minority attack: b4–b5 to leave Black a weak c-pawn, with rooks on the b- and c-files. Another plan is f3 and e4 in the centre.',
      other:
        'Your chances are on the kingside: a knight on e4, pieces aimed at White’s king, sometimes ...f5. Meet b5 with ...cxb5 or ...c5 when it is safe.',
    },
    fr: {
      name: 'Carlsbad',
      owner:
        'L’attaque de minorité : b4–b5 pour laisser aux Noirs un pion c faible, avec les tours sur les colonnes b et c. Autre plan : f3 puis e4 au centre.',
      other:
        'Tes chances sont à l’aile roi : un cavalier en e4, des pièces tournées vers le roi blanc, parfois ...f5. Réponds à b5 par ...cxb5 ou ...c5 quand c’est sûr.',
    },
  },
  'advance-chain': {
    en: {
      name: 'Advanced pawn chain',
      owner:
        'Pawns on d4 and e5 give you space on the kingside: attack there and keep d4 solid, it holds the whole chain.',
      other:
        'Strike the base of the chain: ...c5 against d4, then ...f6 against e5. Add pressure on d4 with ...Nc6 and ...Qb6.',
    },
    fr: {
      name: 'Chaîne de pions avancée',
      owner:
        'Les pions d4 et e5 te donnent de l’espace à l’aile roi : attaque là-bas et garde d4 solide, il tient toute la chaîne.',
      other:
        'Frappe la base de la chaîne : ...c5 contre d4, puis ...f6 contre e5. Ajoute de la pression sur d4 avec ...Cc6 et ...Db6.',
    },
  },
  'closed-centre': {
    en: {
      name: 'Closed e-pawn centre',
      owner:
        'A slow centre: manoeuvre (Re1, the knight via d2 and f1 to g3), keep the bishop on the a2–g8 diagonal and prepare the d4 break.',
      other:
        'Same kind of plan: ...Re8, ...h6, a knight via e7 to g6, and the freeing ...d5 when it is safe.',
    },
    fr: {
      name: 'Centre fermé en e4–e5',
      owner:
        'Un centre lent : manœuvre (Te1, le cavalier par d2 et f1 vers g3), garde le fou sur la diagonale a2–g8 et prépare la poussée d4.',
      other:
        'Le même genre de plan : ...Te8, ...h6, un cavalier par e7 vers g6, et la libération ...d5 quand c’est sûr.',
    },
  },
  slav: {
    en: {
      name: 'Slav',
      owner:
        'Bring the light-squared bishop out (...Bf5 or ...Bg4) before ...e6 locks it in, then build a solid ...e6 setup.',
      other:
        'Develop and press on d5; if Black takes on c4, win the pawn back with e3 and Bxc4 and aim for the e4 push.',
    },
    fr: {
      name: 'Slave',
      owner:
        'Sors le fou de cases blanches (...Ff5 ou ...Fg4) avant que ...e6 ne l’enferme, puis bâtis une structure solide avec ...e6.',
      other:
        'Développe et mets la pression sur d5 ; si les Noirs prennent en c4, reprends le pion avec e3 et Fxc4, et vise la poussée e4.',
    },
  },
  qgd: {
    en: {
      name: 'Queen’s Gambit Declined',
      owner:
        'Hold d5, finish development (...Be7, ...O-O), then free the game with ...c5, or ...dxc4 followed by ...c5 or ...e5. Your light-squared bishop is the problem piece: find it a diagonal.',
      other:
        'Press on d5 (a bishop pin on g5, a rook on c1, the queen on c2), or exchange on d5 and start the minority attack.',
    },
    fr: {
      name: 'Gambit dame refusé',
      owner:
        'Tiens d5, finis ton développement (...Fe7, ...O-O), puis libère le jeu par ...c5, ou ...dxc4 suivi de ...c5 ou ...e5. Ton fou de cases blanches est la pièce à problème : trouve-lui une diagonale.',
      other:
        'Mets la pression sur d5 (le clouage Fg5, une tour en c1, la dame en c2), ou échange en d5 et lance l’attaque de minorité.',
    },
  },
  london: {
    en: {
      name: 'London pyramid',
      owner:
        'Pawns c3–d4–e3 with the bishop already out: a knight on e5, the other bishop on d3 aiming at h7, then a kingside attack or the e4 push.',
      other:
        'Hit the centre with ...c5 and the b2 pawn with ...Qb6; ...Nh5 or ...Bd6 trades off the strong bishop.',
    },
    fr: {
      name: 'Pyramide du Londres',
      owner:
        'Pions c3–d4–e3 avec le fou déjà sorti : un cavalier en e5, l’autre fou en d3 qui vise h7, puis une attaque à l’aile roi ou la poussée e4.',
      other:
        'Frappe le centre avec ...c5 et le pion b2 avec ...Db6 ; ...Ch5 ou ...Fd6 échange le fou gênant.',
    },
  },
  'big-centre': {
    en: {
      name: 'Big pawn centre',
      owner:
        'Two centre pawns give you space: support them with pieces and push one only when it wins something. An overextended centre becomes a target.',
      other:
        'Let them have the centre, then attack it with pawn levers (the c- or f-pawn, or a centre pawn of your own) and pieces aimed at it.',
    },
    fr: {
      name: 'Grand centre de pions',
      owner:
        'Deux pions centraux te donnent de l’espace : soutiens-les avec tes pièces et n’en pousse un que s’il gagne quelque chose. Un centre trop avancé devient une cible.',
      other:
        'Laisse-lui le centre, puis attaque-le avec des leviers de pions (le pion c ou f, ou un pion central à toi) et des pièces qui le visent.',
    },
  },
};

export const CAMP_PRINCIPLE_TEXTS: Record<CampPrinciple, Record<Language, string>> = {
  develops: { en: 'brings a piece into play', fr: 'met une pièce en jeu' },
  castles: { en: 'puts the king in safety', fr: 'met le roi à l’abri' },
  'centre-pawn': { en: 'claims the centre with a pawn', fr: 'prend le centre avec un pion' },
  'contests-centre': { en: 'adds control of the centre', fr: 'contrôle davantage le centre' },
  'pawn-break': {
    en: 'challenges the enemy pawns (a pawn break)',
    fr: 'attaque les pions adverses (une rupture)',
  },
  'rook-open-file': {
    en: 'puts a rook on an open file',
    fr: 'place une tour sur une colonne ouverte',
  },
  'same-piece-twice': {
    en: 'moves the same piece twice while others still wait',
    fr: 'joue deux fois la même pièce alors que d’autres attendent',
  },
  'early-queen': {
    en: 'brings the queen out early, where it can be chased',
    fr: 'sort la dame tôt, où elle peut être chassée',
  },
  'knight-rim': {
    en: 'puts a knight on the edge, where it does less',
    fr: 'met un cavalier au bord, où il agit moins',
  },
  'king-walk': {
    en: 'moves the king with queens still on',
    fr: 'déplace le roi alors que les dames sont là',
  },
  'weakens-king': {
    en: 'pushes a pawn in front of the castled king',
    fr: 'avance un pion devant le roi roqué',
  },
  'creates-isolated': { en: 'leaves an isolated pawn', fr: 'laisse un pion isolé' },
  'creates-doubled': { en: 'doubles its own pawns', fr: 'double ses propres pions' },
  'flank-pawn': {
    en: 'spends a move on the side while development is unfinished',
    fr: 'joue sur l’aile alors que le développement n’est pas fini',
  },
};
