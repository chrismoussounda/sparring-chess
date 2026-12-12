import { z } from 'zod';
import type { CardMove } from './drill.js';
import { pgnMoves, type RepertoireColor, type RepertoireMove } from './repertoire.js';
import type { SrsCard } from './srs.js';

export interface StarterRepertoire {
  id: string;
  color: RepertoireColor;
  /** What the starter answers: the whole White repertoire, or Black against a first move. */
  against: 'all' | 'e4' | 'd4';
  pgn: string;
}

/**
 * Main lines for players around 1000–1400 (PLAN §2.3), a few moves deep so the coverage view
 * shows where to go on. Lines that transpose stop where they meet another line.
 */
export const STARTER_REPERTOIRES: readonly StarterRepertoire[] = [
  {
    id: 'italian',
    color: 'white',
    against: 'all',
    pgn: `1. e4 e5 (1... c5 2. c3 d5 (2... Nf6 3. e5 Nd5 4. d4 cxd4 5. Nf3) (2... e6 3. d4 d5 4. e5)
(2... d6 3. d4 Nf6 4. Bd3) (2... Nc6 3. d4 d5 4. exd5 Qxd5) 3. exd5 Qxd5 4. d4 Nc6 5. Nf3)
(1... e6 2. d4 d5 3. Nc3 Nf6 (3... Bb4 4. e5 c5 5. a3) (3... dxe4 4. Nxe4 Nd7 5. Nf3) 4. e5 Nfd7
5. f4 c5 6. Nf3) (1... c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6 5. Be2)
(1... d5 2. exd5 Qxd5 (2... Nf6 3. d4 Nxd5 4. Nf3) 3. Nc3 Qa5 (3... Qd6 4. d4 Nf6 5. Nf3)
(3... Qd8 4. d4 Nf6 5. Nf3) 4. d4 Nf6 5. Nf3) (1... d6 2. d4 Nf6 3. Nc3 g6 4. Be3)
(1... g6 2. d4 Bg7 3. Nc3 d6 4. Be3) (1... Nf6 2. e5 Nd5 3. d4 d6 4. Nf3)
(1... Nc6 2. Nf3 e5 (2... d5 3. exd5 Qxd5 4. Nc3))
2. Nf3 Nc6 (2... d6 3. d4 exd4 (3... Nf6 4. Nc3) 4. Nxd4 Nf6 5. Nc3)
(2... Nf6 3. Nxe5 d6 4. Nf3 Nxe4 5. d4 d5 6. Bd3) 3. Bc4 Bc5
(3... Nf6 4. d3 Be7 5. O-O O-O 6. Re1) (3... Be7 4. d4 d6 5. Nc3) (3... h6 4. d4 exd4 5. O-O)
4. c3 Nf6 (4... d6 5. d4 exd4 6. cxd4 Bb6 7. Nc3) 5. d3 d6 (5... O-O 6. O-O d5 7. exd5 Nxd5 8. Re1)
6. O-O O-O 7. Re1 a6 8. Bb3 *`,
  },
  {
    id: 'london',
    color: 'white',
    against: 'all',
    pgn: `1. d4 d5 (1... Nf6 2. Bf4 g6 (2... e6 3. e3 c5 4. c3 Nc6 5. Nd2) 3. e3 Bg7 4. Nf3 O-O
5. Be2 d6 6. h3) (1... e6 2. Bf4 d5 3. e3 Nf6) (1... c5 2. d5 e5 3. e4 d6 4. Nc3)
(1... f5 2. Bf4 Nf6 3. e3 e6 4. Nf3) 2. Bf4 Nf6 (2... c5 3. e3 Nc6 4. c3 Qb6 5. Qb3)
3. e3 c5 (3... e6 4. Nf3 Bd6 5. Bg3 O-O 6. Bd3) (3... Bf5 4. c4 e6 5. Nc3)
(3... g6 4. Nf3 Bg7 5. Be2 O-O 6. O-O) 4. c3 Nc6 5. Nd2 e6 (5... Qb6 6. Qb3)
6. Ngf3 Bd6 7. Bg3 O-O 8. Bd3 *`,
  },
  {
    id: 'caro-kann',
    color: 'black',
    against: 'e4',
    pgn: `1. e4 c6 2. d4 (2. Nc3 d5 3. Nf3 Bg4 4. h3 Bxf3 5. Qxf3 e6) (2. Nf3 d5 3. Nc3)
(2. c4 d5 3. exd5 cxd5 4. cxd5 Nf6) (2. d3 d5 3. Nd2 e5 4. Ngf3 Bd6) 2... d5
3. e5 (3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7) (3. Nd2 dxe4 4. Nxe4)
(3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6 6. Bf4 Bg4) (3. f3 e6 4. Nc3 Bb4)
3... Bf5 4. Nf3 (4. Nc3 e6 5. g4 Bg6 6. Nge2 c5) (4. h4 h5 5. c4 e6) 4... e6 5. Be2 c5 *`,
  },
  {
    id: 'open-game',
    color: 'black',
    against: 'e4',
    pgn: `1. e4 e5 2. Nf3 (2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4) (2. Bc4 Nf6 3. d3 Bc5)
(2. d4 exd4 3. Qxd4 Nc6 4. Qe3 Nf6) (2. f4 d5 3. exd5 exf4) 2... Nc6
3. Bc4 (3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O)
(3. d4 exd4 4. Nxd4 Nf6 5. Nxc6 bxc6 6. e5 Qe7 7. Qe2 Nd5) (3. Nc3 Nf6 4. d4 exd4 5. Nxd4 Bb4)
3... Bc5 4. c3 (4. O-O Nf6 5. d3 d6) (4. d3 Nf6 5. O-O) (4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O Nge7)
4... Nf6 5. d4 exd4 6. e5 d5 7. Bb5 Ne4 8. cxd4 Bb6 *`,
  },
  {
    id: 'queens-gambit-declined',
    color: 'black',
    against: 'd4',
    pgn: `1. d4 (1. c4 e6 2. Nc3 d5 3. d4) (1. Nf3 d5 2. d4 (2. g3 Nf6 3. Bg2 e6 4. O-O Be7 5. d3 O-O))
(1. g3 d5 2. Bg2 Nf6) (1. b3 e5 2. Bb2 Nc6 3. e3 d5) (1. f4 d5 2. Nf3 Nf6 3. e3 g6)
1... d5 2. c4 (2. Nf3 Nf6 3. c4 e6) (2. Bf4 Nf6 3. e3 c5 4. c3 Nc6 5. Nd2 e6)
(2. e3 Nf6 3. Bd3 c5 4. c3 Nc6 5. f4 Bg4) (2. Bg5 h6 3. Bh4 c6) 2... e6
3. Nc3 (3. Nf3 Nf6 4. Nc3) (3. cxd5 exd5 4. Nc3 Nf6) (3. g3 Nf6 4. Bg2 Be7 5. Nf3 O-O)
3... Nf6 4. Bg5 (4. Nf3 Be7 5. Bf4 O-O 6. e3 c5) (4. cxd5 exd5 5. Bg5 c6 6. e3 Bf5)
4... Be7 5. e3 O-O 6. Nf3 Nbd7 *`,
  },
];

/** How deep, in plies from the start, a beginner's starter is taught; it grows as drills pass. */
export const STARTER_DEPTHS = [4, 8, 12] as const;
export type StarterDepth = (typeof STARTER_DEPTHS)[number];

export const BEGINNER_STARTERS: Record<RepertoireColor, readonly string[]> = {
  white: ['italian'],
  black: ['open-game', 'queens-gambit-declined'],
};

const starterIds = STARTER_REPERTOIRES.map((starter) => starter.id) as [string, ...string[]];

export const starterRequestSchema = z.object({
  key: z.enum(starterIds),
  depth: z.union([z.literal(4), z.literal(8), z.literal(12)]),
});
export type StarterRequest = z.infer<typeof starterRequestSchema>;

export const starterById = (id: string) => STARTER_REPERTOIRES.find((s) => s.id === id);

export const starterMoves = (starter: StarterRepertoire, depth: StarterDepth): RepertoireMove[] =>
  pgnMoves(starter.color, starter.pgn, depth);

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

/** The deepest step whose moves are all in the repertoire; null when not even the first is. */
export function starterDepth(
  starter: StarterRepertoire,
  moves: readonly RepertoireMove[],
): StarterDepth | null {
  const have = new Set(moves.map(keyOf));
  let depth: StarterDepth | null = null;
  for (const step of STARTER_DEPTHS) {
    if (!starterMoves(starter, step).every((move) => have.has(keyOf(move)))) break;
    depth = step;
  }
  return depth;
}

// A missed drill always comes back after the 10-minute learning step; any success waits longer.
const MISSED_INTERVAL_MS = 10 * 60_000;

const lastDrillPassed = (card: SrsCard | null | undefined) =>
  !!card?.lastReview &&
  new Date(card.due).getTime() - new Date(card.lastReview).getTime() > MISSED_INTERVAL_MS;

/**
 * The next step once every own move of the current one passed its last drill; else null.
 * `drilled` is what the drill asks (the repertoire after its fixes): a move a fix replaced counts
 * through the fix's card, and a move cut off below a fix stops the growth, since the drill would
 * never ask the moves added below it.
 */
export function starterGrowth(
  starter: StarterRepertoire,
  moves: readonly CardMove[],
  drilled: readonly CardMove[] = moves,
): StarterDepth | null {
  const depth = starterDepth(starter, moves);
  if (depth === null) return null;
  const next = STARTER_DEPTHS[STARTER_DEPTHS.indexOf(depth) + 1];
  if (next === undefined) return null;
  const cards = new Map(drilled.map((move) => [keyOf(move), move.card]));
  const fixes = new Map(drilled.filter((move) => move.habit).map((move) => [move.position, move]));
  const own = starterMoves(starter, depth).filter((move) => move.own);
  return own.every((move) => {
    const fix = fixes.get(move.position);
    if (fix?.habit?.uci === move.uci) return lastDrillPassed(fix.card);
    return cards.has(keyOf(move)) && lastDrillPassed(cards.get(keyOf(move)));
  })
    ? next
    : null;
}
