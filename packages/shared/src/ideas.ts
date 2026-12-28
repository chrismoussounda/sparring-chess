import { Chess } from 'chess.js';
import { positionKey } from './chess/game.js';
import type { Language } from './i18n.js';
import type { RepertoireColor } from './repertoire.js';

export interface IdeaText {
  title: string;
  plan: string;
  structure: string;
  watch: string;
}

export interface OpeningIdea {
  id: string;
  /** The side whose plan the card explains. */
  color: RepertoireColor;
  /** SAN moves from the start to the position the card explains. */
  line: string;
  text: Record<Language, IdeaText>;
}

export interface TrapText {
  name: string;
  idea: string;
  lesson: string;
}

export interface OpeningTrap {
  id: string;
  setter: RepertoireColor;
  /** SAN moves from the start to the end of the trap. */
  line: string;
  /** Index in `line` of the move that falls into the trap. */
  errorPly: number;
  /** A sound move instead of the error, checked with Stockfish at depth 20. */
  safe: string;
  text: Record<Language, TrapText>;
}

// Checked against Wikipedia (Giuoco Piano, Two Knights Defense, London System, Caro–Kann Defence,
// Ruy Lopez, Queen's Gambit, Queen's Gambit Declined) and ChessBase's Openings #1 for ...a6 and ...Ba7.
export const OPENING_IDEAS: readonly OpeningIdea[] = [
  {
    id: 'giuoco-piano',
    color: 'white',
    line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3',
    text: {
      en: {
        title: 'Italian Game: Giuoco Piano',
        plan: 'c3 prepares d4 to take the centre, or a slow d3 with Re1, Bb3 and the knight going Nbd2–f1–g3.',
        structure: 'Pawns on e4 and c3–d3 (or c3–d4): the bishop on c4 aims at f7.',
        watch:
          'Do not rush Ng5 alone: castle first. After ...Nf6, d4 exd4 cxd4 Bb4+, block with Bd2 or Nbd2: Nc3 is a gambit, since ...Nxe4 takes the e4 pawn.',
      },
      fr: {
        title: 'Partie italienne : Giuoco Piano',
        plan: 'c3 prépare d4 pour prendre le centre, ou un d3 tranquille avec Te1, Fb3 et le cavalier qui passe par Cbd2–f1–g3.',
        structure: 'Pions en e4 et c3–d3 (ou c3–d4) : ton fou c4 vise f7.',
        watch:
          'Ne lance pas Cg5 tout seul : roque d’abord. Après ...Cf6, d4 exd4 cxd4 Fb4+, interpose Fd2 ou Cbd2 : Cc3 est un gambit, car ...Cxe4 prend le pion e4.',
      },
    },
  },
  {
    id: 'two-knights-d3',
    color: 'white',
    line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3',
    text: {
      en: {
        title: 'Two Knights: the quiet d3',
        plan: 'd3 protects e4 and avoids sharp lines. Castle, play Re1, c3 and Bb3, then look for d4 or a kingside attack.',
        structure: 'A quiet centre (e4–d3 against e5): the fight is about the d4 and d5 squares.',
        watch:
          'An early Ng5 hits f7, but after ...O-O it only loses time. Castle and finish your development first.',
      },
      fr: {
        title: 'Défense des deux cavaliers : le coup tranquille d3',
        plan: 'd3 protège e4 et évite les lignes tranchantes. Roque, joue Te1, c3 et Fb3, puis cherche d4 ou une attaque à l’aile roi.',
        structure: 'Un centre calme (e4–d3 contre e5) : la lutte porte sur les cases d4 et d5.',
        watch:
          'Un Cg5 précoce attaque f7, mais après ...O-O il fait juste perdre du temps. Roque et termine ton développement d’abord.',
      },
    },
  },
  {
    id: 'london-pyramid',
    color: 'white',
    line: 'd4 d5 Bf4 Nf6 e3 c5 c3',
    text: {
      en: {
        title: 'London System: the pyramid',
        plan: 'Build c3–d4–e3, develop Nbd2, Ngf3 and Bd3, castle, then go for Ne5 and a kingside attack.',
        structure:
          'The pawn triangle c3–d4–e3 with the bishop already out on f4: very hard to break.',
        watch:
          '...Qb6 hits b2: answer with Qb3 or Qc2. Keep a retreat square for the f4 bishop (h2 or g3).',
      },
      fr: {
        title: 'Système de Londres : la pyramide',
        plan: 'Construis c3–d4–e3, développe Cbd2, Cgf3 et Fd3, roque, puis vise Ce5 et une attaque à l’aile roi.',
        structure:
          'Le triangle de pions c3–d4–e3 avec le fou déjà sorti en f4 : très dur à casser.',
        watch:
          '...Db6 attaque b2 : réponds par Db3 ou Dc2. Garde une case de retraite au fou f4 (h2 ou g3).',
      },
    },
  },
  {
    id: 'caro-advance',
    color: 'black',
    line: 'e4 c6 d4 d5 e5 Bf5',
    text: {
      en: {
        title: 'Caro-Kann: Advance Variation',
        plan: 'Your light-squared bishop gets out before ...e6. Then ...e6, ...c5 to hit d4, and ...Nc6, ...Qb6 against it.',
        structure: 'White has space with the e5 pawn; you attack the base of the chain on d4.',
        watch:
          'After Nc3 and g4, retreat to g6 (never ...Be4). Against an immediate g4, ...Be4 and only then ...Bg6. Do not take on d4 too early if it frees White’s pieces.',
      },
      fr: {
        title: 'Caro-Kann : variante d’avance',
        plan: 'Ton fou de cases blanches sort avant ...e6. Ensuite ...e6, ...c5 contre d4, puis ...Cc6 et ...Db6 contre ce pion.',
        structure:
          'Les Blancs ont de l’espace avec le pion e5 ; toi, tu attaques la base de la chaîne en d4.',
        watch:
          'Après Cc3 et g4, recule en g6 (jamais ...Fe4). Contre un g4 immédiat, ...Fe4 puis ...Fg6. Ne prends pas en d4 trop tôt si ça libère les pièces blanches.',
      },
    },
  },
  {
    id: 'caro-classical',
    color: 'black',
    line: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5',
    text: {
      en: {
        title: 'Caro-Kann: Classical Variation',
        plan: 'No hurry: ...Bg6, ...Nd7, ...Ngf6, ...e6 and castle. Your position is solid with no weak pawn.',
        structure:
          'You gave up the centre for free piece play: pawns on c6 and e6 make a strong wall.',
        watch:
          'After h4, play ...h6 at once: when h5 comes, the bishop drops back to h7. Answer Bd3 by trading the light-squared bishops (...Bxd3).',
      },
      fr: {
        title: 'Caro-Kann : variante classique',
        plan: 'Pas de précipitation : ...Fg6, ...Cd7, ...Cgf6, ...e6 et roque. Ta position est solide, sans pion faible.',
        structure:
          'Tu as cédé le centre contre un jeu de pièces libre : les pions c6 et e6 forment un mur solide.',
        watch:
          'Après h4, joue tout de suite ...h6 : quand h5 arrive, le fou recule en h7. Réponds à Fd3 en échangeant les fous de cases blanches (...Fxd3).',
      },
    },
  },
  {
    id: 'italian-black',
    color: 'black',
    line: 'e4 e5 Nf3 Nc6 Bc4 Bc5',
    text: {
      en: {
        title: 'Italian Game as Black',
        plan: 'Mirror White: ...Nf6, ...d6, castle, then ...a6 and ...Ba7 so the bishop keeps its diagonal when White pushes d4 or b4.',
        structure: 'Pawns on e4 and e5: each bishop aims at the other king’s f-pawn.',
        watch:
          'f7 is your weak point: watch Ng5 ideas, the Evans Gambit (b4), and the c3–d4 push that hits your bishop and e5.',
      },
      fr: {
        title: 'Partie italienne avec les Noirs',
        plan: 'Fais comme les Blancs : ...Cf6, ...d6, roque, puis ...a6 et ...Fa7 pour que ton fou garde sa diagonale quand les Blancs poussent d4 ou b4.',
        structure: 'Pions en e4 et e5 : chaque fou vise le pion f de l’autre roi.',
        watch:
          'f7 est ton point faible : surveille les idées Cg5, le gambit Evans (b4) et la poussée c3–d4 qui attaque ton fou et e5.',
      },
    },
  },
  {
    id: 'ruy-lopez-black',
    color: 'black',
    line: 'e4 e5 Nf3 Nc6 Bb5 a6',
    text: {
      en: {
        title: 'Ruy Lopez: Morphy Defence',
        plan: 'Put the question to the bishop at once. Then ...Nf6, ...Be7, ...b5 and ...d6, and castle: a classic setup.',
        structure:
          'White’s bishop presses on c6, the defender of e5; you hold e5 and gain space on the queenside.',
        watch:
          'After Bxc6 dxc6, Nxe5 is not a free pawn: ...Qd4 wins it back. Later, ...b5 and ...c5–c4 can even trap the bishop on b3 (Noah’s Ark).',
      },
      fr: {
        title: 'Partie espagnole : défense Morphy',
        plan: 'Questionne le fou tout de suite. Puis ...Cf6, ...Fe7, ...b5 et ...d6, et roque : une installation classique.',
        structure:
          'Le fou blanc pèse sur c6, le défenseur de e5 ; tu tiens e5 et prends de l’espace à l’aile dame.',
        watch:
          'Après Fxc6 dxc6, Cxe5 ne gagne pas un pion : ...Dd4 le reprend. Plus tard, ...b5 et ...c5–c4 peuvent même enfermer le fou en b3 (l’arche de Noé).',
      },
    },
  },
  {
    id: 'qgd-black',
    color: 'black',
    line: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7',
    text: {
      en: {
        title: 'Queen’s Gambit Declined',
        plan: 'Castle, play ...Nbd7 and ...c6 or ...h6, then free your game with ...dxc4 and ...e5, or ...c5.',
        structure:
          'The d5 pawn holds the centre; your light-squared bishop on c8 is the piece to free later.',
        watch:
          'After cxd5 exd5, Nxd5? just drops a knight: with your bishop on e7 the f6 knight is not pinned, so ...Nxd5 wins a piece.',
      },
      fr: {
        title: 'Gambit dame refusé',
        plan: 'Roque, joue ...Cbd7 et ...c6 ou ...h6, puis libère ton jeu avec ...dxc4 et ...e5, ou ...c5.',
        structure:
          'Le pion d5 tient le centre ; ton fou de cases blanches en c8 est la pièce à libérer plus tard.',
        watch:
          'Après cxd5 exd5, Cxd5 ? perd simplement un cavalier : avec ton fou en e7, le cavalier f6 n’est pas cloué, donc ...Cxd5 gagne une pièce.',
      },
    },
  },
  {
    id: 'vs-london-black',
    color: 'black',
    line: 'd4 d5 Bf4 Nf6 e3 c5',
    text: {
      en: {
        title: 'Against the London',
        plan: 'Hit the centre early with ...c5, then ...Nc6 and ...Qb6 against b2, before White’s setup is complete.',
        structure: 'White builds c3–d4–e3; your pawns on c5 and d5 contest d4.',
        watch:
          'If White ignores b2, take it only when your queen can get out again. With a White knight on c3, ...Qb6 allows Nb5. After ...e6, ...Bd6 trades off the strong f4 bishop.',
      },
      fr: {
        title: 'Contre le Londres',
        plan: 'Frappe le centre tôt avec ...c5, puis ...Cc6 et ...Db6 contre b2, avant que l’installation blanche soit finie.',
        structure: 'Les Blancs construisent c3–d4–e3 ; tes pions c5 et d5 contestent d4.',
        watch:
          'Si les Blancs oublient b2, ne le prends que si ta dame peut ressortir. Avec un cavalier blanc en c3, ...Db6 permet Cb5. Après ...e6, ...Fd6 échange le fort fou f4.',
      },
    },
  },
  {
    id: 'queens-gambit-white',
    color: 'white',
    line: 'd4 d5 c4',
    text: {
      en: {
        title: 'Queen’s Gambit',
        plan: 'c4 challenges the d5 pawn. If Black takes it, develop with Nf3 and e3, then win the pawn back with Bxc4. If Black holds d5, bring out Nc3, Nf3 and Bg5 and keep up the pressure.',
        structure:
          'After cxd5 exd5 you have an extra pawn in the centre: prepare e4, or push b4–b5 to leave Black a weak pawn on c6.',
        watch:
          'It is hardly a gambit: after ...dxc4 and e3, ...b5 does not hold the pawn, because a4 breaks up the chain. Black’s freeing moves are ...c5 and ...e5.',
      },
      fr: {
        title: 'Gambit dame',
        plan: 'c4 conteste le pion d5. Si les Noirs le prennent, développe-toi avec Cf3 et e3, puis reprends le pion par Fxc4. S’ils tiennent d5, sors Cc3, Cf3 et Fg5 et garde la pression.',
        structure:
          'Après cxd5 exd5, tu as un pion de plus au centre : prépare e4, ou pousse b4–b5 pour laisser aux Noirs un pion faible en c6.',
        watch:
          'Ce n’est presque pas un gambit : après ...dxc4 et e3, ...b5 ne garde pas le pion, car a4 casse la chaîne. Les Noirs se libèrent par ...c5 et ...e5.',
      },
    },
  },
];

export const OPENING_TRAPS: readonly OpeningTrap[] = [
  {
    id: 'scholar',
    setter: 'white',
    line: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#',
    errorPly: 5,
    safe: 'g6',
    text: {
      en: {
        name: 'Scholar’s Mate',
        idea: 'Queen and bishop both hit f7, which only the king defends.',
        lesson:
          'When the queen and bishop aim at f7, block the queen with ...g6 or defend f7 with ...Qe7 before playing ...Nf6.',
      },
      fr: {
        name: 'Coup du berger',
        idea: 'La dame et le fou attaquent f7, que seul le roi défend.',
        lesson:
          'Quand la dame et le fou visent f7, bloque la dame avec ...g6 ou défends f7 avec ...De7 avant de jouer ...Cf6.',
      },
    },
  },
  {
    id: 'fried-liver',
    setter: 'white',
    line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3',
    errorPly: 9,
    safe: 'Na5',
    text: {
      en: {
        name: 'Fried Liver Attack',
        idea: 'The knight sacrifice on f7 drags the king to e6, where the queen and the c3 knight pile up on the d5 knight, pinned by the c4 bishop.',
        lesson:
          'After 5.exd5, play ...Na5 and the game stays level. Taking back with ...Nxd5 is risky: after 6.Nxf7 or 6.d4, White keeps a strong attack that is very hard to defend over the board.',
      },
      fr: {
        name: 'Attaque Fegatello (Fried Liver)',
        idea: 'Le sacrifice du cavalier en f7 attire le roi en e6 : la dame et le cavalier c3 attaquent alors le cavalier d5, cloué par le fou c4.',
        lesson:
          'Après 5.exd5, joue ...Ca5 et la partie reste égale. Reprendre par ...Cxd5 est risqué : après 6.Cxf7 ou 6.d4, les Blancs gardent une attaque forte, très difficile à tenir sur l’échiquier.',
      },
    },
  },
  {
    id: 'legal-mate',
    setter: 'white',
    line: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
    errorPly: 9,
    safe: 'dxe5',
    text: {
      en: {
        name: 'Légal’s Mate',
        idea: 'White ignores the pin with Nxe5 and gives up the queen: the bishop and both knights mate the king.',
        lesson:
          'A pin against the queen is not absolute: the knight may still move. Before taking the queen, check what the freed pieces do. Take back on e5 instead: after Qxg4 you are only a pawn down, not mated.',
      },
      fr: {
        name: 'Mat de Légal',
        idea: 'Les Blancs ignorent le clouage par Cxe5 et donnent la dame : le fou et les deux cavaliers matent le roi.',
        lesson:
          'Un clouage contre la dame n’est pas absolu : le cavalier peut quand même bouger. Avant de prendre la dame, regarde ce que font les pièces libérées. Reprends plutôt en e5 : après Dxg4 tu n’as qu’un pion de moins, pas de mat.',
      },
    },
  },
  {
    id: 'blackburne-shilling',
    setter: 'black',
    line: 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#',
    errorPly: 8,
    safe: 'O-O',
    text: {
      en: {
        name: 'Blackburne Shilling Gambit',
        idea: 'Black leaves e5 hanging; if White grabs it and then f7, the queen takes g2 and the knight mates on f3.',
        lesson:
          '3...Nd4 is a bad move: take the knight (4.Nxd4) or castle. Grabbing e5 already gives Black easy play, and after 4...Qg5 never take f7 with the knight: castle and give the e5 knight back.',
      },
      fr: {
        name: 'Gambit Blackburne Shilling',
        idea: 'Les Noirs laissent e5 en prise ; si les Blancs le prennent puis prennent f7, la dame prend g2 et le cavalier mate en f3.',
        lesson:
          '3...Cd4 est un mauvais coup : prends le cavalier (4.Cxd4) ou roque. Prendre e5 donne déjà un jeu facile aux Noirs, et après 4...Dg5 ne prends jamais f7 avec le cavalier : roque et rends le cavalier e5.',
      },
    },
  },
  {
    id: 'englund',
    setter: 'black',
    line: 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#',
    errorPly: 10,
    safe: 'Nc3',
    text: {
      en: {
        name: 'Englund Gambit Trap',
        idea: 'The queen raids b2; if White attacks it with Bc3, ...Bb4 pins the bishop to the king and the a1 rook still falls; if 7.Qd2?, ...Bxc3 8.Qxc3 Qc1 is mate.',
        lesson:
          'After ...Qxb2, play Nc3: the d1 queen now guards a1 and c1 stays covered. Material is level, but White is well ahead in development and will chase the black queen.',
      },
      fr: {
        name: 'Piège du gambit Englund',
        idea: 'La dame pille b2 ; si les Blancs l’attaquent par Fc3, ...Fb4 cloue le fou sur le roi et la tour a1 tombe quand même ; si 7.Dd2 ?, ...Fxc3 8.Dxc3 Dc1 est mat.',
        lesson:
          'Après ...Dxb2, joue Cc3 : la dame d1 protège alors a1 et c1 reste couverte. Le matériel est égal, mais les Blancs ont une belle avance de développement et vont chasser la dame noire.',
      },
    },
  },
  {
    id: 'elephant',
    setter: 'black',
    line: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8',
    errorPly: 10,
    safe: 'e3',
    text: {
      en: {
        name: 'Elephant Trap',
        idea: 'Nxd5 seems to win a pawn because the f6 knight is pinned, but ...Nxd5! gives up the queen: after Bxd8, ...Bb4+ wins it back and Black ends up a piece for a pawn.',
        lesson:
          'While Black’s bishop is still on f8, the f6 knight is not really pinned: if the bishop takes the queen, ...Bb4+ wins it back. Keep developing with e3.',
      },
      fr: {
        name: 'Piège de l’éléphant',
        idea: 'Cxd5 semble gagner un pion car le cavalier f6 est cloué, mais ...Cxd5 ! donne la dame : après Fxd8, ...Fb4+ la reprend et les Noirs gagnent une pièce contre un pion.',
        lesson:
          'Tant que le fou noir est encore en f8, le cavalier f6 n’est pas vraiment cloué : si le fou prend la dame, ...Fb4+ la reprend. Continue ton développement avec e3.',
      },
    },
  },
  {
    id: 'caro-smothered',
    setter: 'white',
    line: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#',
    errorPly: 9,
    safe: 'Ndf6',
    text: {
      en: {
        name: 'Caro-Kann Smothered Mate',
        idea: 'With the queen on e2, Nd6 is mate: the e7 pawn is pinned and the king has no square.',
        lesson: 'With a White queen on e2 and a knight on e4, play ...Ndf6, never ...Ngf6.',
      },
      fr: {
        name: 'Mat étouffé dans la Caro-Kann',
        idea: 'Avec la dame en e2, Cd6 est mat : le pion e7 est cloué et le roi n’a aucune case.',
        lesson: 'Avec une dame blanche en e2 et un cavalier en e4, joue ...Cdf6, jamais ...Cgf6.',
      },
    },
  },
];

function playSan(line: string) {
  const chess = new Chess();
  const moves = line.split(' ').map((san) => chess.move(san));
  return { chess, moves };
}

let ideasByPosition: Map<string, OpeningIdea> | undefined;

/** The idea card of a position, keyed like repertoire positions. */
export function ideaAt(position: string): OpeningIdea | undefined {
  ideasByPosition ??= new Map(
    OPENING_IDEAS.map((idea) => [positionKey(playSan(idea.line).chess.fen()), idea]),
  );
  return ideasByPosition.get(position);
}

export const trapMoves = (trap: OpeningTrap) =>
  playSan(trap.line).moves.map((move) => move.from + move.to + (move.promotion ?? ''));
