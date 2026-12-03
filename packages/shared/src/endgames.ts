import { Chess } from 'chess.js';
import type { Language } from './i18n.js';
import type { Side } from './chess/game.js';
import type { MistakeStatus } from './games/views.js';
import { tablebaseOutcome, type TablebaseCategory, type TablebaseOutcome } from './tablebase.js';

export const ENDGAME_CHAPTERS = ['mates', 'pawns', 'queens', 'rooks', 'minors'] as const;
export type EndgameChapter = (typeof ENDGAME_CHAPTERS)[number];

/**
 * When a lesson is over: the lone king mated, a pawn promoted, every enemy piece but the king
 * won, or the draw held for `HOLD_MOVES` moves.
 */
export type EndgameFinish = 'mate' | 'promote' | 'bare-king' | 'hold';

export const HOLD_MOVES = 12;

export interface EndgameLessonText {
  title: string;
  goal: string;
  method: string;
}

/** A fixed theory position; the player takes the side to move against perfect defence. */
export interface EndgameLesson {
  id: string;
  chapter: EndgameChapter;
  /** At most 5 pieces, so the local Syzygy files can check and play it. */
  fen: string;
  goal: Exclude<TablebaseOutcome, 'loss'>;
  finish: EndgameFinish;
  text: Record<Language, EndgameLessonText>;
}

export const ENDGAME_LESSONS: readonly EndgameLesson[] = [
  {
    id: 'queen-mate',
    chapter: 'mates',
    fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
    goal: 'win',
    finish: 'mate',
    text: {
      en: {
        title: 'Mate with king and queen',
        goal: 'Checkmate the lone king.',
        method:
          'Put your queen a knight’s move away from the enemy king to shrink its box, always leaving it a square so it is not stalemated. Once it is on the edge, bring your king up and mate together.',
      },
      fr: {
        title: 'Mat avec roi et dame',
        goal: 'Mate le roi seul.',
        method:
          'Place ta dame à un saut de cavalier du roi adverse pour réduire sa cage, en lui laissant toujours une case pour ne pas le pater. Une fois qu’il est au bord, approche ton roi et donne le mat avec son aide.',
      },
    },
  },
  {
    id: 'rook-mate',
    chapter: 'mates',
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    goal: 'win',
    finish: 'mate',
    text: {
      en: {
        title: 'Mate with king and rook',
        goal: 'Checkmate the lone king.',
        method:
          'Cut the king off along a rank or file with your rook. Bring your king opposite the enemy king and check: the box shrinks by one line. When the kings are not opposite, make a waiting move with the rook.',
      },
      fr: {
        title: 'Mat avec roi et tour',
        goal: 'Mate le roi seul.',
        method:
          'Coupe le roi le long d’une rangée ou d’une colonne avec ta tour. Place ton roi en face du roi adverse et fais échec : la cage perd une ligne. Quand les rois ne sont pas face à face, joue un coup d’attente avec la tour.',
      },
    },
  },
  {
    id: 'bishops-mate',
    chapter: 'mates',
    fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
    goal: 'win',
    finish: 'mate',
    text: {
      en: {
        title: 'Mate with two bishops',
        goal: 'Checkmate the lone king.',
        method:
          'Side by side, the bishops make a wall the king cannot cross. Push the wall forward with your king’s help, drive the enemy king into a corner and mate it there. Watch out for stalemate in the corner.',
      },
      fr: {
        title: 'Mat avec deux fous',
        goal: 'Mate le roi seul.',
        method:
          'Côte à côte, les fous forment un mur que le roi ne peut pas traverser. Avance ce mur avec l’aide de ton roi, pousse le roi adverse dans un coin et mate-le là. Attention au pat dans le coin.',
      },
    },
  },
  {
    id: 'bishop-knight-mate',
    chapter: 'mates',
    fen: '7k/8/8/8/8/8/8/1N2KB2 w - - 0 1',
    goal: 'win',
    finish: 'mate',
    text: {
      en: {
        title: 'Mate with bishop and knight',
        goal: 'Checkmate the lone king within the 50-move rule.',
        method:
          'The hardest basic mate: the king can only be mated in a corner of the bishop’s colour, here a8 or h1. Keep it on the edge and walk it from the wrong corner to the right one with the knight’s W manoeuvre, then mate.',
      },
      fr: {
        title: 'Mat avec fou et cavalier',
        goal: 'Mate le roi seul avant la règle des 50 coups.',
        method:
          'Le mat élémentaire le plus difficile : le roi ne peut être maté que dans un coin de la couleur du fou, ici a8 ou h1. Garde-le au bord et fais-le passer du mauvais coin au bon avec la manœuvre en W du cavalier, puis mate.',
      },
    },
  },
  {
    id: 'square-rule',
    chapter: 'pawns',
    fen: '8/8/k7/8/5P2/8/8/7K w - - 0 1',
    goal: 'win',
    finish: 'promote',
    text: {
      en: {
        title: 'The rule of the square',
        goal: 'Promote the pawn.',
        method:
          'Draw a square from the pawn to its promotion rank. If the enemy king cannot step inside it, the pawn runs alone and nothing can catch it.',
      },
      fr: {
        title: 'La règle du carré',
        goal: 'Va à dame avec le pion.',
        method:
          'Trace un carré entre le pion et sa case de promotion. Si le roi adverse ne peut pas y entrer, le pion avance seul et rien ne peut le rattraper.',
      },
    },
  },
  {
    id: 'king-in-front',
    chapter: 'pawns',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    goal: 'win',
    finish: 'promote',
    text: {
      en: {
        title: 'King on the sixth in front of the pawn',
        goal: 'Promote the pawn.',
        method:
          'With your king on the sixth rank in front of its pawn, the win is sure whoever is to move. Step beside the enemy king’s path (Kd6 or Kf6) to reach the seventh rank, then escort the pawn.',
      },
      fr: {
        title: 'Le roi en sixième devant son pion',
        goal: 'Va à dame avec le pion.',
        method:
          'Avec ton roi en sixième rangée devant son pion, le gain est assuré quel que soit le trait. Écarte-toi sur le côté (Rd6 ou Rf6) pour gagner la septième rangée, puis escorte le pion.',
      },
    },
  },
  {
    id: 'key-squares',
    chapter: 'pawns',
    fen: '8/8/8/3k4/8/4K3/4P3/8 w - - 0 1',
    goal: 'win',
    finish: 'promote',
    text: {
      en: {
        title: 'Key squares',
        goal: 'Promote the pawn.',
        method:
          'Lead with the king, not the pawn. A pawn on its second rank wins once your king reaches a key square two ranks ahead of it (d4, e4 or f4 here). The pawn only moves when its king is safely in front.',
      },
      fr: {
        title: 'Les cases clés',
        goal: 'Va à dame avec le pion.',
        method:
          'Avance d’abord ton roi, pas le pion. Un pion sur sa deuxième rangée gagne dès que ton roi atteint une case clé deux rangées devant lui (ici d4, e4 ou f4). Le pion n’avance que quand son roi est bien placé devant lui.',
      },
    },
  },
  {
    id: 'opposition-defence',
    chapter: 'pawns',
    fen: '8/4k3/8/8/4K3/4P3/8/8 b - - 0 1',
    goal: 'draw',
    finish: 'hold',
    text: {
      en: {
        title: 'Defending with the opposition',
        goal: 'Hold the draw against king and pawn.',
        method:
          'Stand in front of the pawn and meet the enemy king face to face, with one square between you and the other side to move: that is the opposition. When you must give way, step straight back so you can take it again.',
      },
      fr: {
        title: 'Défendre avec l’opposition',
        goal: 'Tiens la nulle contre roi et pion.',
        method:
          'Place-toi devant le pion et fais face au roi adverse, une case entre vous, le trait à l’adversaire : c’est l’opposition. Quand tu dois céder, recule tout droit pour pouvoir la reprendre.',
      },
    },
  },
  {
    id: 'rook-pawn',
    chapter: 'pawns',
    fen: '8/8/8/4k3/6K1/7P/8/8 b - - 0 1',
    goal: 'draw',
    finish: 'hold',
    text: {
      en: {
        title: 'The rook’s pawn',
        goal: 'Hold the draw.',
        method:
          'A king in the corner in front of a rook’s pawn can never be driven out. Head back to h8 before the enemy king cuts you off, then stay on h8, g8 and h7: the attacker can only stalemate you or give up the pawn.',
      },
      fr: {
        title: 'Le pion tour',
        goal: 'Tiens la nulle.',
        method:
          'Un roi dans le coin devant un pion tour ne peut jamais en être chassé. Rentre vers h8 avant que le roi adverse te coupe la route, puis reste sur h8, g8 et h7 : l’attaquant ne peut que te pater ou lâcher le pion.',
      },
    },
  },
  {
    id: 'queen-vs-pawn',
    chapter: 'queens',
    fen: '8/8/8/8/8/8/3pk3/1Q5K w - - 0 1',
    goal: 'win',
    finish: 'bare-king',
    text: {
      en: {
        title: 'Queen against a pawn on the seventh',
        goal: 'Win the pawn.',
        method:
          'Check and pin until the king has to stand in front of its pawn, on the promotion square. That gives your king a free move: bring it one step closer, and repeat until it can help take the pawn.',
      },
      fr: {
        title: 'Dame contre pion en septième',
        goal: 'Gagne le pion.',
        method:
          'Fais échec et cloue jusqu’à ce que le roi doive se placer devant son pion, sur la case de promotion. Ton roi gagne alors un temps : rapproche-le d’une case, et recommence jusqu’à ce qu’il aide à prendre le pion.',
      },
    },
  },
  {
    id: 'bishop-pawn-defence',
    chapter: 'queens',
    fen: '8/8/8/8/1Q6/8/2pk4/7K b - - 0 1',
    goal: 'draw',
    finish: 'hold',
    text: {
      en: {
        title: 'The stalemate trick against the queen',
        goal: 'Hold the draw with a c-pawn on the seventh.',
        method:
          'Stay next to your pawn. Against a c-pawn the queen gains no free move: when your king is pushed away, head for the corner, because taking the pawn there would be stalemate.',
      },
      fr: {
        title: 'Le pat contre la dame',
        goal: 'Tiens la nulle avec un pion c en septième.',
        method:
          'Reste à côté de ton pion. Contre un pion c, la dame ne gagne pas de temps : quand ton roi est repoussé, file vers le coin, car prendre le pion serait alors pat.',
      },
    },
  },
  {
    id: 'queen-vs-rook',
    chapter: 'queens',
    fen: '8/8/2k5/3r4/8/4K3/8/7Q w - - 0 1',
    goal: 'win',
    finish: 'bare-king',
    text: {
      en: {
        title: 'Queen against rook',
        goal: 'Win the rook within the 50-move rule.',
        method:
          'Drive the king to the edge with your king and queen together, keeping the rook away from your king. Then force the rook to leave its king, and win it with a fork: a check that also attacks the rook.',
      },
      fr: {
        title: 'Dame contre tour',
        goal: 'Gagne la tour avant la règle des 50 coups.',
        method:
          'Repousse le roi au bord avec ton roi et ta dame ensemble, en tenant la tour loin de ton roi. Force ensuite la tour à quitter son roi, et gagne-la par une fourchette : un échec qui attaque aussi la tour.',
      },
    },
  },
  {
    id: 'lucena',
    chapter: 'rooks',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    goal: 'win',
    finish: 'promote',
    text: {
      en: {
        title: 'The Lucena position: build a bridge',
        goal: 'Promote the pawn.',
        method:
          'Your king is stuck in front of its pawn. First cut the enemy king off with a check (Rd1+). Then put your rook on the fourth rank, step out with the king, and block the side checks with the rook: that is the bridge.',
      },
      fr: {
        title: 'La position de Lucena : construire le pont',
        goal: 'Va à dame avec le pion.',
        method:
          'Ton roi est bloqué devant son pion. Coupe d’abord le roi adverse avec un échec (Td1+). Place ensuite ta tour sur la quatrième rangée, sors ton roi et interpose la tour contre les échecs latéraux : c’est le pont.',
      },
    },
  },
  {
    id: 'philidor',
    chapter: 'rooks',
    fen: '3k4/R7/7r/3PK3/8/8/8/8 b - - 0 1',
    goal: 'draw',
    finish: 'hold',
    text: {
      en: {
        title: 'The Philidor position',
        goal: 'Hold the draw with rook against rook and pawn.',
        method:
          'Keep your rook on the sixth rank so the enemy king cannot come forward. As soon as the pawn steps onto that rank, send your rook to the far end and check from behind: the king has no shelter.',
      },
      fr: {
        title: 'La position de Philidor',
        goal: 'Tiens la nulle avec tour contre tour et pion.',
        method:
          'Garde ta tour sur la sixième rangée pour empêcher le roi adverse d’avancer. Dès que le pion arrive sur cette rangée, envoie ta tour tout au fond et fais échec par derrière : le roi n’a plus d’abri.',
      },
    },
  },
  {
    id: 'rook-vs-pawn',
    chapter: 'rooks',
    fen: '8/8/2k5/8/8/8/6p1/K6R w - - 0 1',
    goal: 'win',
    finish: 'bare-king',
    text: {
      en: {
        title: 'Rook against a running pawn',
        goal: 'Win the pawn.',
        method:
          'Stop the pawn first: put your rook on its promotion square or behind it. Then take it while the enemy king is still too far to defend it.',
      },
      fr: {
        title: 'Tour contre pion passé',
        goal: 'Gagne le pion.',
        method:
          'Arrête d’abord le pion : place ta tour sur sa case de promotion ou derrière lui. Prends-le ensuite tant que le roi adverse est trop loin pour le défendre.',
      },
    },
  },
  {
    id: 'right-bishop',
    chapter: 'minors',
    fen: '6k1/8/5K2/7P/8/8/8/2B5 w - - 0 1',
    goal: 'win',
    finish: 'promote',
    text: {
      en: {
        title: 'Bishop of the right colour',
        goal: 'Promote the pawn.',
        method:
          'Your bishop controls h8, the promotion square, so the enemy king cannot hold the corner. Push the pawn with its king and bishop, and leave the king a move so it is never stalemated.',
      },
      fr: {
        title: 'Le fou de la bonne couleur',
        goal: 'Va à dame avec le pion.',
        method:
          'Ton fou contrôle h8, la case de promotion, donc le roi adverse ne peut pas tenir le coin. Pousse le pion avec ton roi et ton fou, et laisse toujours un coup au roi adverse pour éviter le pat.',
      },
    },
  },
  {
    id: 'wrong-bishop',
    chapter: 'minors',
    fen: '6k1/8/5K2/7P/8/8/8/3B4 b - - 0 1',
    goal: 'draw',
    finish: 'hold',
    text: {
      en: {
        title: 'The wrong bishop',
        goal: 'Hold the draw against bishop and rook’s pawn.',
        method:
          'This bishop cannot control h8, so a king in the corner can never be chased out. Go to h8 or h7 and stay there: the attacker can only stalemate you.',
      },
      fr: {
        title: 'Le mauvais fou',
        goal: 'Tiens la nulle contre fou et pion tour.',
        method:
          'Ce fou ne contrôle pas h8, donc un roi dans le coin ne peut jamais en être chassé. Va en h8 ou h7 et restes-y : l’attaquant ne peut que te pater.',
      },
    },
  },
];

export function endgameLesson(id: string): EndgameLesson | undefined {
  return ENDGAME_LESSONS.find((lesson) => lesson.id === id);
}

export function lessonSide(lesson: Pick<EndgameLesson, 'fen'>): Side {
  return lesson.fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** Whether a move whose tablebase result is `category` (for its mover) keeps the lesson's goal. */
export function keepsGoal(goal: EndgameLesson['goal'], category: TablebaseCategory): boolean {
  const outcome = tablebaseOutcome(category);
  return goal === 'win' ? outcome === 'win' : outcome !== 'loss';
}

function count(fen: string, piece: string): number {
  return [...(fen.split(' ')[0] ?? '')].filter((c) => c === piece).length;
}

/**
 * Whether the lesson's task is done in `fen`, reached after `playerMoves` moves of the player
 * who kept the goal all along.
 */
export function lessonFinished(
  lesson: Pick<EndgameLesson, 'fen' | 'finish'>,
  fen: string,
  playerMoves: number,
): boolean {
  const white = lessonSide(lesson) === 'white';
  const chess = new Chess(fen);
  switch (lesson.finish) {
    case 'mate':
      return chess.isCheckmate();
    case 'promote': {
      const queen = white ? 'Q' : 'q';
      return count(fen, queen) > count(lesson.fen, queen);
    }
    case 'bare-king': {
      const board = fen.split(' ')[0] ?? '';
      const theirs = [...board].filter((c) => (white ? /[a-z]/ : /[A-Z]/).test(c));
      return theirs.length === 1;
    }
    case 'hold':
      return playerMoves >= HOLD_MOVES || chess.isDraw();
  }
}

export interface EndgameReviewView {
  status: MistakeStatus;
  timesSeen: number;
  timesFixed: number;
  nextDueAt: string | null;
  due: boolean;
}

export interface EndgameLessonView extends EndgameReviewView {
  id: string;
  completed: boolean;
}

/** A position from the player's own game where their move threw the tablebase result away. */
export interface OwnEndgameView extends EndgameReviewView {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  before: 'win' | 'draw';
  after: 'draw' | 'loss';
  pieces: number;
  opponent: string;
  playedAt: string;
}

export interface EndgamesView {
  lessons: EndgameLessonView[];
  own: OwnEndgameView[];
  waiting: { due: number; unseen: number };
}

export interface EndgameAttemptResult {
  status: MistakeStatus;
  timesFixed: number;
  nextDueAt: string;
}
