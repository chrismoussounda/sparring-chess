import type { Lesson, LocalText, TryStep } from './types.js';

const t = (en: string, fr: string): LocalText => ({ en, fr });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

const best = (fen: string, moves: string[], text?: LocalText): TryStep => ({
  kind: 'try',
  fen,
  goal: 'moves',
  moves,
  ...(text && { text }),
});
const check = (fen: string): TryStep => ({ kind: 'try', fen, goal: 'check' });
const mate = (fen: string): TryStep => ({ kind: 'try', fen, goal: 'mate' });
const safe = (fen: string): TryStep => ({ kind: 'try', fen, goal: 'safe' });

const drills = (unit: Lesson['unit'], steps: TryStep[]): Lesson => ({
  id: `${unit}-drills`,
  unit,
  kind: 'drills',
  title: t('Drills', 'Exercices'),
  steps,
});

export const LESSONS: readonly Lesson[] = [
  {
    id: 'rook-and-bishop',
    unit: 'pieces',
    kind: 'lesson',
    title: t('The rook and the bishop', 'La tour et le fou'),
    steps: [
      {
        kind: 'show',
        fen: '7k/8/8/8/3R4/8/8/4K3 w - - 0 1',
        arrows: [
          ['d4', 'd8'],
          ['d4', 'a4'],
          ['d4', 'h4'],
          ['d4', 'd1'],
        ],
        text: t(
          'The rook moves in straight lines, along ranks and files, as far as it likes.',
          'La tour avance en ligne droite, sur les rangées et les colonnes, aussi loin qu’elle veut.',
        ),
      },
      {
        kind: 'show',
        fen: 'k7/8/8/8/3B4/8/8/4K3 w - - 0 1',
        arrows: [
          ['d4', 'a7'],
          ['d4', 'g7'],
          ['d4', 'a1'],
          ['d4', 'g1'],
        ],
        text: t(
          'The bishop moves diagonally and always stays on squares of the same colour.',
          'Le fou se déplace en diagonale et reste toujours sur des cases de la même couleur.',
        ),
      },
      best(
        '7k/8/8/3n4/8/8/8/3RK3 w - - 0 1',
        ['d1d5'],
        t('Take the knight with your rook.', 'Prends le cavalier avec ta tour.'),
      ),
      best(
        '7k/8/8/8/8/2r5/8/B3K3 w - - 0 1',
        ['a1c3'],
        t('Take the rook with your bishop.', 'Prends la tour avec ton fou.'),
      ),
    ],
  },
  {
    id: 'knight-and-pawn',
    unit: 'pieces',
    kind: 'lesson',
    title: t('The knight and the pawn', 'Le cavalier et le pion'),
    steps: [
      {
        kind: 'show',
        fen: 'k7/8/8/8/3N4/8/8/4K3 w - - 0 1',
        arrows: [
          ['d4', 'e6'],
          ['d4', 'f5'],
          ['d4', 'b3'],
          ['d4', 'c2'],
        ],
        text: t(
          'The knight jumps in an L: two squares one way, then one to the side. It can jump over other pieces.',
          'Le cavalier saute en L : deux cases dans un sens, puis une sur le côté. Il peut sauter par-dessus les autres pièces.',
        ),
      },
      {
        kind: 'show',
        fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1',
        arrows: [
          ['e4', 'e5'],
          ['e4', 'd5'],
        ],
        text: t(
          'A pawn moves straight ahead, but it captures one square diagonally forward.',
          'Le pion avance tout droit, mais il prend en diagonale, une case vers l’avant.',
        ),
      },
      best(
        '4k3/8/5q2/8/4N3/8/8/4K3 w - - 0 1',
        ['e4f6'],
        t('Take the queen with your knight.', 'Prends la dame avec ton cavalier.'),
      ),
      best(
        '4k3/8/8/2n1b3/3P4/8/8/4K3 w - - 0 1',
        ['d4c5', 'd4e5'],
        t('Take a piece with your pawn.', 'Prends une pièce avec ton pion.'),
      ),
    ],
  },
  drills('pieces', [
    best('6k1/8/8/8/1q6/8/8/1R4K1 w - - 0 1', ['b1b4']),
    best('6k1/8/8/8/8/5r2/8/3B2K1 w - - 0 1', ['d1f3']),
    best('6k1/8/8/2r5/8/1N6/8/6K1 w - - 0 1', ['b3c5']),
    best('6k1/8/8/8/8/4n3/3P4/6K1 w - - 0 1', ['d2e3']),
    best('6k1/8/8/7r/8/8/8/3QK3 w - - 0 1', ['d1h5']),
  ]),
  {
    id: 'check',
    unit: 'checkmate',
    kind: 'lesson',
    title: t('Check', 'L’échec'),
    steps: [
      {
        kind: 'show',
        fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1',
        arrows: [['e1', 'e8']],
        text: t(
          'Check: the rook attacks the king. Black must answer at once: move the king, block, or take the piece that gives check.',
          'Échec : la tour attaque le roi. Les Noirs doivent répondre tout de suite : bouger le roi, s’interposer ou prendre la pièce qui donne échec.',
        ),
      },
      check('3k4/8/8/8/8/8/8/R5K1 w - - 0 1'),
      check('6k1/p7/8/3N4/8/8/8/6K1 w - - 0 1'),
    ],
  },
  {
    id: 'checkmate',
    unit: 'checkmate',
    kind: 'lesson',
    title: t('Checkmate', 'L’échec et mat'),
    steps: [
      {
        kind: 'show',
        fen: 'R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1',
        arrows: [['a8', 'g8']],
        text: t(
          'Checkmate: the king is in check and has no way out. The game is over.',
          'Échec et mat : le roi est en échec et ne peut plus s’en sortir. La partie est finie.',
        ),
      },
      mate('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'),
      mate('7k/8/7K/8/8/8/8/R7 w - - 0 1'),
    ],
  },
  drills('checkmate', [
    check('4k3/p7/8/8/2B5/8/8/4K3 w - - 0 1'),
    mate('1k6/ppp5/8/8/8/8/8/6RK w - - 0 1'),
    mate('6k1/8/6K1/8/8/8/8/Q7 w - - 0 1'),
    check('7k/p7/8/4N3/8/8/8/K7 w - - 0 1'),
    mate('6k1/5ppp/8/8/8/8/8/4Q1K1 w - - 0 1'),
  ]),
  {
    id: 'back-rank',
    unit: 'mate-patterns',
    kind: 'lesson',
    title: t('The back-rank mate', 'Le mat du couloir'),
    steps: [
      {
        kind: 'show',
        fen: '6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1',
        arrows: [['d1', 'd8']],
        text: t(
          'The king is stuck behind its own pawns. A rook or a queen on the last rank gives mate.',
          'Le roi est coincé derrière ses propres pions. Une tour ou une dame sur la dernière rangée fait mat.',
        ),
      },
      mate('6k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1'),
      mate('1k6/ppp5/8/8/8/8/8/K2Q4 w - - 0 1'),
    ],
  },
  {
    id: 'queen-kiss',
    unit: 'mate-patterns',
    kind: 'lesson',
    title: t('The queen kiss', 'Le baiser de la dame'),
    steps: [
      {
        kind: 'show',
        fen: '6k1/6Q1/6K1/8/8/8/8/8 b - - 0 1',
        arrows: [['g6', 'g7']],
        text: t(
          'The queen lands right next to the king, protected by another piece, so the king cannot take it.',
          'La dame se pose juste à côté du roi, protégée par une autre pièce : le roi ne peut pas la prendre.',
        ),
      },
      mate('6k1/Q7/5K2/8/8/8/8/8 w - - 0 1'),
      mate('7k/8/7B/8/8/8/8/K5Q1 w - - 0 1'),
    ],
  },
  drills('mate-patterns', [
    mate('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'),
    mate('5k2/8/5K2/8/8/1Q6/8/8 w - - 0 1'),
    mate('k7/pp6/8/8/8/8/8/4R1K1 w - - 0 1'),
    mate('6k1/5p1p/6p1/8/3Q4/2B5/8/6K1 w - - 0 1'),
    mate('7k/6pp/8/8/8/8/8/2R3K1 w - - 0 1'),
  ]),
  {
    id: 'free-pieces',
    unit: 'hanging',
    kind: 'lesson',
    title: t('Free pieces', 'Les pièces gratuites'),
    steps: [
      {
        kind: 'show',
        fen: '6k1/5ppp/8/3n4/8/8/5PPP/3R2K1 w - - 0 1',
        arrows: [['d1', 'd5']],
        text: t(
          'A piece is hanging when nothing defends it: you can take it for free. Before every move, look for those first.',
          'Une pièce est en prise quand rien ne la défend : tu peux la prendre gratuitement. Avant chaque coup, cherche-les d’abord.',
        ),
      },
      best(
        '6k1/5ppp/2b5/8/8/8/5PPP/2R3K1 w - - 0 1',
        ['c1c6'],
        t('Win the free bishop.', 'Gagne le fou gratuit.'),
      ),
      best(
        '6k1/5ppp/8/8/2n1q3/8/3N1PPP/6K1 w - - 0 1',
        ['d2e4'],
        t('Take the piece that nobody defends.', 'Prends la pièce que personne ne défend.'),
      ),
    ],
  },
  {
    id: 'save-your-piece',
    unit: 'hanging',
    kind: 'lesson',
    title: t('Save your piece', 'Mets ta pièce à l’abri'),
    steps: [
      {
        kind: 'show',
        fen: '6k1/5ppp/8/8/8/2n5/5PPP/1R4K1 w - - 0 1',
        arrows: [['c3', 'b1']],
        text: t(
          'When one of your pieces is attacked, move it to a square where it cannot be taken, or defend it.',
          'Quand une de tes pièces est attaquée, mets-la sur une case où elle ne peut pas être prise, ou défends-la.',
        ),
      },
      safe('6k1/5ppp/8/8/8/2n5/5PPP/1R4K1 w - - 0 1'),
      safe('6k1/5ppp/8/8/3p4/4B3/5PPP/6K1 w - - 0 1'),
    ],
  },
  drills('hanging', [
    best('6k1/5ppp/8/8/8/1r6/5PPP/1R4K1 w - - 0 1', ['b1b3']),
    best('6k1/5ppp/8/4q3/8/2B5/5PPP/6K1 w - - 0 1', ['c3e5']),
    safe('6k1/5ppp/8/2p5/3N4/8/5PPP/6K1 w - - 0 1'),
    best('6k1/5ppp/8/1n6/8/8/5PPP/1R4K1 w - - 0 1', ['b1b5']),
    safe('6k1/5ppp/8/8/1b6/8/3Q1PPP/6K1 w - - 0 1'),
  ]),
  {
    id: 'knight-fork',
    unit: 'forks',
    kind: 'lesson',
    title: t('The knight fork', 'La fourchette du cavalier'),
    steps: [
      {
        kind: 'show',
        fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
        arrows: [
          ['c7', 'e8'],
          ['c7', 'a8'],
        ],
        text: t(
          'A fork: one piece attacks two at once. Here the knight checks the king and attacks the rook: the rook is lost.',
          'Une fourchette : une pièce en attaque deux à la fois. Ici le cavalier fait échec au roi et attaque la tour : la tour est perdue.',
        ),
      },
      best(
        '4k3/8/8/1q3r2/8/8/4N3/4K3 w - - 0 1',
        ['e2d4'],
        t(
          'Fork the queen and the rook with your knight.',
          'Fais une fourchette sur la dame et la tour avec ton cavalier.',
        ),
      ),
      best(
        '2q1k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
        ['b5d6'],
        t(
          'Check the king and attack the queen at the same time.',
          'Fais échec au roi et attaque la dame en même temps.',
        ),
      ),
    ],
  },
  {
    id: 'pawn-and-queen-forks',
    unit: 'forks',
    kind: 'lesson',
    title: t('Pawn and queen forks', 'Les fourchettes du pion et de la dame'),
    steps: [
      {
        kind: 'show',
        fen: '6k1/8/3r1n2/4P3/8/8/8/6K1 b - - 0 1',
        arrows: [
          ['e5', 'd6'],
          ['e5', 'f6'],
        ],
        text: t(
          'Pawns and queens fork too. A pawn fork is the best kind: the pawn is worth less than either piece.',
          'Les pions et la dame font aussi des fourchettes. Celle du pion est la meilleure : il vaut moins que chacune des deux pièces.',
        ),
      },
      best(
        '6k1/8/8/2r1n3/8/3P4/8/6K1 w - - 0 1',
        ['d3d4'],
        t('Fork two pieces with a pawn.', 'Fais une fourchette avec un pion.'),
      ),
      best(
        '6k1/8/8/n7/8/8/8/3Q2K1 w - - 0 1',
        ['d1d5', 'd1d8'],
        t(
          'Check the king and attack the knight with your queen.',
          'Fais échec au roi et attaque le cavalier avec ta dame.',
        ),
      ),
    ],
  },
  drills('forks', [
    best('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7']),
    best('6k1/8/3r1n2/8/4P3/8/8/6K1 w - - 0 1', ['e4e5']),
    best('2r3k1/8/8/3N4/8/8/8/6K1 w - - 0 1', ['d5e7']),
    best('6k1/8/8/8/8/8/n7/3Q2K1 w - - 0 1', ['d1d5', 'd1b3']),
    best('7k/4q3/8/4N3/8/8/8/6K1 w - - 0 1', ['e5g6']),
  ]),
  {
    id: 'pin',
    unit: 'pins',
    kind: 'lesson',
    title: t('The pin', 'Le clouage'),
    steps: [
      {
        kind: 'show',
        fen: '4k3/8/2n5/8/B7/8/8/4K3 b - - 0 1',
        arrows: [['a4', 'e8']],
        text: t(
          'A pin: the knight cannot move, because the bishop would then attack the king behind it.',
          'Un clouage : le cavalier ne peut pas bouger, sinon le fou attaquerait le roi derrière lui.',
        ),
      },
      best(
        '4k3/3n4/8/8/8/8/8/4KB2 w - - 0 1',
        ['f1b5'],
        t(
          'Pin the knight to the king with your bishop.',
          'Cloue le cavalier sur le roi avec ton fou.',
        ),
      ),
      best(
        '4k3/8/4n3/8/8/8/8/R5K1 w - - 0 1',
        ['a1e1'],
        t(
          'Pin the knight to the king with your rook.',
          'Cloue le cavalier sur le roi avec ta tour.',
        ),
      ),
    ],
  },
  {
    id: 'attack-the-pin',
    unit: 'pins',
    kind: 'lesson',
    title: t('Attack the pinned piece', 'Attaque la pièce clouée'),
    steps: [
      {
        kind: 'show',
        fen: '4k3/8/2n5/8/B2P4/8/8/4K3 w - - 0 1',
        arrows: [['d4', 'd5']],
        text: t(
          'A pinned piece is an easy target: attack it again, with a pawn if you can. It cannot run away.',
          'Une pièce clouée est une cible facile : attaque-la encore, avec un pion si tu peux. Elle ne peut pas s’enfuir.',
        ),
      },
      best(
        '4k3/8/2n5/8/B2P4/8/8/4K3 w - - 0 1',
        ['d4d5'],
        t('Attack the pinned knight with a pawn.', 'Attaque le cavalier cloué avec un pion.'),
      ),
      best(
        '4k3/8/8/4n3/8/8/5P2/4R1K1 w - - 0 1',
        ['f2f4'],
        t('Attack the pinned knight with a pawn.', 'Attaque le cavalier cloué avec un pion.'),
      ),
    ],
  },
  drills('pins', [
    best('6k1/5n2/8/8/8/8/4B3/5K2 w - - 0 1', ['e2c4']),
    best('4k3/4n3/8/8/8/8/8/R5K1 w - - 0 1', ['a1e1']),
    best('8/4k3/5n2/6B1/4P3/8/8/4K3 w - - 0 1', ['e4e5']),
    best('k7/8/n7/8/8/8/8/1R4K1 w - - 0 1', ['b1a1']),
    best('3k4/8/3b4/8/2P5/8/8/3R2K1 w - - 0 1', ['c4c5']),
  ]),
  {
    id: 'skewer',
    unit: 'skewers',
    kind: 'lesson',
    title: t('The skewer', 'L’enfilade'),
    steps: [
      {
        kind: 'show',
        fen: '4q3/8/8/4k3/8/8/8/4R1K1 b - - 0 1',
        arrows: [
          ['e1', 'e5'],
          ['e5', 'e8'],
        ],
        text: t(
          'A skewer is a pin the other way round: the king is attacked first, has to step aside, and the piece behind it is lost.',
          'L’enfilade, c’est un clouage à l’envers : le roi est attaqué d’abord, il doit s’écarter, et la pièce derrière lui est perdue.',
        ),
      },
      best(
        '4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1',
        ['a1e1'],
        t(
          'Skewer the king and the queen with your rook.',
          'Fais une enfilade sur le roi et la dame avec ta tour.',
        ),
      ),
      best(
        '4r3/8/2k5/8/8/8/8/3B2K1 w - - 0 1',
        ['d1a4'],
        t(
          'Skewer the king and the rook with your bishop.',
          'Fais une enfilade sur le roi et la tour avec ton fou.',
        ),
      ),
    ],
  },
  drills('skewers', [
    best('8/8/8/3k3q/8/8/8/R5K1 w - - 0 1', ['a1a5']),
    best('6q1/8/8/3k4/8/8/8/3B3K w - - 0 1', ['d1b3']),
    best('3k3r/8/8/8/8/8/8/Q5K1 w - - 0 1', ['a1a8']),
    best('1q6/8/8/8/1k6/8/8/4R1K1 w - - 0 1', ['e1b1']),
    best('7q/8/5k2/8/8/8/5B2/6K1 w - - 0 1', ['f2d4']),
  ]),
  {
    id: 'promote',
    unit: 'endgames',
    kind: 'lesson',
    title: t('Make a queen', 'Fais une dame'),
    steps: [
      {
        kind: 'show',
        fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1',
        arrows: [['e7', 'e8']],
        text: t(
          'A pawn that reaches the last rank becomes a queen. In the endgame, push your free pawns.',
          'Un pion qui arrive sur la dernière rangée devient une dame. En finale, pousse tes pions libres.',
        ),
      },
      best('8/3P4/8/8/8/8/k7/6K1 w - - 0 1', ['d7d8q'], t('Make a queen.', 'Fais une dame.')),
      best(
        '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1',
        ['e7d8q'],
        t('Make a queen without losing it.', 'Fais une dame sans la perdre.'),
      ),
    ],
  },
  {
    id: 'queen-mate',
    unit: 'endgames',
    kind: 'lesson',
    title: t('Mate with king and queen', 'Mater avec le roi et la dame'),
    steps: [
      {
        kind: 'show',
        fen: '7k/7Q/6K1/8/8/8/8/8 b - - 0 1',
        arrows: [['g6', 'h7']],
        text: t(
          'Against a lone king: push it to the edge with your queen, bring your king close, then mate. Always leave it a move until you can mate, or it is stalemate: a draw.',
          'Contre un roi seul : repousse-le au bord avec ta dame, rapproche ton roi, puis fais mat. Laisse-lui toujours un coup tant que tu ne peux pas mater, sinon c’est pat : partie nulle.',
        ),
      },
      mate('7k/8/6K1/8/8/8/8/1Q6 w - - 0 1'),
      mate('8/8/8/8/8/1Q6/2K5/k7 w - - 0 1'),
    ],
  },
  drills('endgames', [
    best('8/6P1/8/8/8/k7/8/4K3 w - - 0 1', ['g7g8q']),
    mate('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'),
    mate('8/8/8/8/8/6K1/R7/7k w - - 0 1'),
    best('3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1', ['e7d8q']),
    mate('5k2/8/5K2/8/8/8/8/Q7 w - - 0 1'),
  ]),
  {
    id: 'center',
    unit: 'openings',
    kind: 'lesson',
    title: t('Take the centre', 'Prends le centre'),
    steps: [
      {
        kind: 'show',
        fen: START,
        arrows: [
          ['e2', 'e4'],
          ['d2', 'd4'],
          ['g1', 'f3'],
        ],
        text: t(
          'In the opening, take the centre with a pawn, bring out your knights and bishops, and castle early.',
          'Dans l’ouverture, prends le centre avec un pion, sors tes cavaliers et tes fous, et roque tôt.',
        ),
      },
      best(
        START,
        ['e2e4', 'd2d4'],
        t('Take the centre with a pawn.', 'Prends le centre avec un pion.'),
      ),
      best(
        E4_E5,
        ['g1f3', 'b1c3', 'f1c4', 'f1b5'],
        t('Bring out a piece towards the centre.', 'Sors une pièce vers le centre.'),
      ),
    ],
  },
  {
    id: 'castle',
    unit: 'openings',
    kind: 'lesson',
    title: t('Castle early', 'Roque tôt'),
    steps: [
      {
        kind: 'show',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        arrows: [
          ['e1', 'g1'],
          ['h1', 'f1'],
        ],
        text: t(
          'Castling puts your king safe in the corner and brings your rook into the game in one move.',
          'Le roque met ton roi à l’abri dans le coin et fait entrer ta tour dans le jeu, en un seul coup.',
        ),
      },
      best(
        'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        ['e1g1'],
        t('Castle now.', 'Roque maintenant.'),
      ),
      best(
        'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        ['f1c4', 'f1b5', 'b1c3', 'd2d4'],
        t(
          'Bring out another piece, or take more of the centre.',
          'Sors une autre pièce, ou prends encore plus de centre.',
        ),
      ),
    ],
  },
  drills('openings', [
    best(
      START,
      ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
      t('Play a good first move.', 'Joue un bon premier coup.'),
    ),
    best(E4_E5, ['g1f3', 'b1c3', 'f1c4'], t('Bring out a piece.', 'Sors une pièce.')),
    best(
      'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      ['e1g1'],
      t('Put your king in safety.', 'Mets ton roi à l’abri.'),
    ),
    best(
      'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2',
      ['c2c4', 'g1f3', 'c1f4', 'b1c3'],
      t(
        'Bring out a piece or take more of the centre.',
        'Sors une pièce ou prends encore plus de centre.',
      ),
    ),
    best(
      'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      ['e4d5'],
      t('Take the pawn in the centre.', 'Prends le pion du centre.'),
    ),
  ]),
];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
