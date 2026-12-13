import type { Lesson, LocalText, TryStep } from './types.js';

const t = (en: string, fr: string): LocalText => ({ en, fr });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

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

const lichess = (puzzle: string, fen: string, move: string, text?: LocalText): TryStep => ({
  kind: 'try',
  fen,
  goal: 'moves',
  moves: [move],
  puzzle,
  ...(text && { text }),
});
const lichessMate = (puzzle: string, fen: string): TryStep => ({
  kind: 'try',
  fen,
  goal: 'mate',
  puzzle,
});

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
        '7k/6pp/8/8/8/2r5/5PPP/B5K1 w - - 0 1',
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
    lichess('TZvaZ', '5k2/5p2/3N4/2p5/2P5/6PP/pr6/2K5 w - - 0 48', 'c1b2'),
    lichess('HzpLj', '8/5kpp/4p3/3n4/1P6/P2r4/4nKPP/5R2 w - - 0 29', 'f2e2'),
    lichess('TI9MI', '7R/1P3p1k/8/6p1/7p/7P/1r4P1/6K1 b - - 1 37', 'h7h8'),
    lichess('CerEm', '5bk1/5p1p/6p1/8/7P/1Q1qB1P1/2p2PK1/8 w - - 0 40', 'b3d3'),
    lichess('SRr7K', '4k3/8/p4n2/1p3P2/1P1P1bP1/2P3K1/P7/8 w - - 0 40', 'g3f4'),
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
    lichessMate('Cal8F', '8/5p2/4p1p1/7k/5P2/5KP1/2rp4/3R4 w - - 2 41'),
    lichessMate('4K85X', '4r2k/p5qp/5Q2/4R3/8/3r2P1/5PP1/6K1 w - - 0 36'),
    lichessMate('0ZoP2', 'Qn4k1/p6p/6p1/4q3/1P6/3p4/P4PPP/R5K1 b - - 0 20'),
    lichessMate('EOP13', '4r2k/2b3p1/4q1Qp/8/6RP/P5PK/8/8 w - - 0 49'),
    lichessMate('KAsRb', '8/1Q3p1k/6pp/3pPp2/3q1P2/1p6/6PP/R6K b - - 0 34'),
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
    lichessMate('5b2vZ', 'r3k2r/1p1qpp1p/6p1/p2P4/1b1QP3/8/P4PPP/2R2KNR w kq - 0 16'),
    lichessMate('MJe2y', '2r1r1k1/5p1p/p4pp1/1pp1q3/4P2Q/PP1P3R/2P2PPP/R5K1 b - - 3 26'),
    lichessMate('Oo2Yb', '6k1/1pp2ppp/6r1/2Pp4/pP1BP1P1/P3n1PK/8/R1R5 b - - 0 28'),
    lichessMate('GJjIX', 'kr5r/5R2/p1N2p1p/2P1b1p1/8/8/PP3PPP/6K1 w - - 1 30'),
    lichessMate('BvSRV', 'r1bqkb1r/pp1pnppp/2n1p3/4P3/2B1N3/5N2/PB3PPP/R2QK2R w KQkq - 5 10'),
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
    lichess('CJW0k', 'r3r1k1/pb4bp/1Np3p1/3n1p2/2Q5/8/PPPP1PPP/RNB1R1K1 b - - 0 15', 'e8e1'),
    lichess('41Y85', '4r3/1bQ5/1p1p1kp1/1PpPp3/2P1n3/6nP/4B1P1/2R3K1 b - - 0 32', 'g3e2'),
    lichess('PeWFo', '2kr3r/p1p1bppp/Pp2pnq1/1P2n3/6b1/2PPBN2/4BPPP/R1Q2RK1 w - - 1 18', 'f3e5'),
    lichess('3DakY', 'rn5r/ppp1nk2/7p/4b1p1/5pb1/2N2N2/PPP3PP/R1BR2K1 w - - 0 13', 'f3e5'),
    lichess('K0ark', '1k3br1/p1p2p2/3p1Qp1/2p2N1p/4R3/2P4P/P4PP1/qN4K1 b - - 0 18', 'a1b1'),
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
        '2r3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1',
        ['d5e7'],
        t(
          'Fork the king and the rook with your knight.',
          'Fais une fourchette sur le roi et la tour avec ton cavalier.',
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
        '6k1/5ppp/8/2r1n3/8/3P4/5PPP/5RK1 w - - 0 1',
        ['d3d4'],
        t('Fork two pieces with a pawn.', 'Fais une fourchette avec un pion.'),
      ),
      best(
        'r4rk1/pp4pp/5p2/n7/8/8/PP3PPP/3Q1RK1 w - - 0 1',
        ['d1d5'],
        t(
          'Check the king and attack the knight with your queen.',
          'Fais échec au roi et attaque le cavalier avec ta dame.',
        ),
      ),
    ],
  },
  drills('forks', [
    lichess('SZF4T', '8/8/1ppp4/p3k3/P1P2pp1/1PP5/5K1R/8 b - - 1 56', 'g4g3'),
    lichess('18SQC', '2kr2nr/np1q2pp/3b1p2/3Npb2/8/3P1N2/PPP1BPPP/R2Q1RK1 w - - 0 12', 'd5b6'),
    lichess('397L7', '8/6p1/5p1k/7p/4p3/4N1qP/r5P1/3RR1K1 w - - 2 41', 'e3f5'),
    lichess('BjQm0', 'r3r1k1/1p1q1pp1/3p3p/pp1Pp3/2P1Nn2/P2P2QP/1P3PP1/R4RK1 b - - 1 20', 'f4e2'),
    lichess('P4ZuK', '8/5p2/3b2k1/3P1p2/8/PK3N2/1P4rp/7R w - - 2 42', 'f3h4'),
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
        '4k3/p4ppp/2q5/8/P7/8/5PPP/R4BK1 w - - 0 1',
        ['f1b5'],
        t('Pin the queen to the king with your bishop.', 'Cloue la dame sur le roi avec ton fou.'),
      ),
      best(
        '4k3/pp4pp/4q3/8/5B2/8/PP3KPP/R7 w - - 0 1',
        ['a1e1'],
        t('Pin the queen to the king with your rook.', 'Cloue la dame sur le roi avec ta tour.'),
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
        '4k2r/ppp2ppp/2n5/8/B2P4/8/PP3PPP/5RK1 w - - 0 1',
        ['d4d5'],
        t('Attack the pinned knight with a pawn.', 'Attaque le cavalier cloué avec un pion.'),
      ),
      best(
        '2r1k3/pp4pp/3p4/4n3/8/8/PP3PPP/2B1R1K1 w - - 0 1',
        ['f2f4'],
        t('Attack the pinned knight with a pawn.', 'Attaque le cavalier cloué avec un pion.'),
      ),
    ],
  },
  drills('pins', [
    lichess('RiAFm', 'r2qkbnr/p5pp/1pp1P3/3p4/3QP3/8/PPP3PP/RNB2RK1 b kq - 0 11', 'f8c5'),
    lichess('JO4gV', '2k4r/1pp1b3/p7/5p1p/P2R4/2P2Pp1/1P4P1/3R2K1 b - - 1 27', 'e7c5'),
    lichess('6VcUH', 'r1b2rk1/pp1qbpp1/3p3p/2pP1P2/4P3/2N1Q1PP/PPP5/2KR1B1R b - - 0 18', 'e7g5'),
    lichess('EnfVf', 'r1bqk3/ppp2pp1/2nr1n2/4p2p/2P4P/1P4P1/P3NRB1/RNB2QK1 b q - 0 13', 'd6d1'),
    lichess('JNPDj', '4r3/ppp2q1k/3pNr1p/3P4/1P6/P4PpQ/6P1/R5K1 w - - 1 30', 'e6g5'),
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
        '4r3/5ppp/2k5/8/8/8/5PPP/3B2K1 w - - 0 1',
        ['d1a4'],
        t(
          'Skewer the king and the rook with your bishop.',
          'Fais une enfilade sur le roi et la tour avec ton fou.',
        ),
      ),
    ],
  },
  drills('skewers', [
    lichess('1dxYv', 'r1b1k1n1/1p3pq1/p3p3/3P4/8/2N1QB2/PP3P2/R3K3 b Qq - 3 18', 'g7g1'),
    lichess('BgPwi', '1Q6/4kp2/8/1K2P1p1/7p/2P5/8/5r2 b - - 2 51', 'f1b1'),
    lichess('Ezn7j', 'r4r2/1q3k2/2pb2p1/p1p1p1P1/P1PpPp2/1P1P1P2/1B1N3Q/5KR1 w - - 0 31', 'h2h7'),
    lichess('0V4IF', '8/pp6/4nk2/7R/7P/8/r4P2/4K1R1 b - - 6 46', 'a2a1'),
    lichess('3K2TO', '4R3/8/8/8/7k/4K3/8/6r1 b - - 3 63', 'g1e1'),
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
      best('8/3P4/8/1r6/8/8/k7/6K1 w - - 0 1', ['d7d8q'], t('Make a queen.', 'Fais une dame.')),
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
    lichess('EYpIs', '2b5/1P6/2P5/4N1p1/4p3/4K1k1/8/7q w - - 0 63', 'b7c8q'),
    lichess('NqOpS', '8/4kP2/4r3/5K1p/8/6P1/7P/8 w - - 5 57', 'f7f8q'),
    lichess('SWZ8B', '1r6/4P3/5b1P/8/6P1/2pk4/4R1K1/8 w - - 1 46', 'e7e8q'),
    lichessMate('PcYRT', '8/2R5/1p6/1P5P/2P5/5k2/1r6/5K2 b - - 0 38'),
    lichessMate('6iq4u', '8/8/8/8/7N/1R5n/5K2/r6k w - - 3 51'),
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
        'r1bqkb1r/pppp1ppp/2n5/4p3/2B1N3/5N2/PPPP1PPP/R1BQK2R b KQkq - 0 5',
        ['d7d5'],
        t(
          'Take the centre with a pawn, and attack two pieces at once.',
          'Prends le centre avec un pion, et attaque deux pièces à la fois.',
        ),
      ),
      lichess(
        'KfzrP',
        'r1bqkbnr/pp3ppp/2n1p3/8/2B5/2Q1PN2/PP3PPP/RNB1K2R b KQkq - 2 7',
        'f8b4',
        t('Bring out a piece, and win the queen.', 'Sors une pièce, et gagne la dame.'),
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
      lichess(
        'TL1UD',
        'r3kb1r/ppp2ppp/2n5/1B6/4P3/5P1P/PP3PP1/R1BK3R b kq - 2 11',
        'e8c8',
        t('Castle, and your rook checks the king.', 'Roque : ta tour fait échec au roi.'),
      ),
      lichess(
        'M64nh',
        'r3k1nr/pbp2ppp/1pn1p3/1B2B3/4P3/2N5/PPP2PPP/R2K3R b kq - 0 10',
        'e8c8',
        t('Castle, and your rook checks the king.', 'Roque : ta tour fait échec au roi.'),
      ),
    ],
  },
  drills('openings', [
    lichess('NiVBq', 'r2qk2r/pQpn1ppp/5n2/2b1p3/2P5/5B2/PP3PPP/RNB2RK1 w kq - 1 11', 'b7a8'),
    lichess('O3QJx', 'rn1q1rk1/ppp1bppp/5p2/3b4/3P4/2N5/PPP1QPPP/2KR1BNR w - - 4 9', 'c3d5'),
    lichess('NmDLr', 'rnb2rk1/ppq2ppp/4pn2/2b5/2Q5/2N2NP1/PP2PPBP/R1B2RK1 b - - 2 10', 'c5f2'),
    lichess('Qs9Tr', 'rnq2rk1/ppp2ppp/1b2b3/3N4/2B1P3/PQ6/1P3PPP/3RK1NR w K - 3 13', 'd5e7'),
    lichess(
      'Tmn7J',
      'r1b2rk1/ppp1n1pp/2n3q1/4bp2/2PN1P2/1P1P2P1/PB1N2BP/R2Q1RK1 b - - 0 13',
      'e5d4',
    ),
  ]),
];

export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
