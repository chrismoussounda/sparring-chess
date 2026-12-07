import { Chess, type Color, type Square } from 'chess.js';
import type { VisionGameId } from './games.js';
import type { Random } from './random.js';
import { fewestMoves, placement, squareColour, SQUARES, type Rider } from './squares.js';

export type VisionRound =
  | { kind: 'find'; square: string }
  | { kind: 'name'; square: string; choices: string[] }
  | { kind: 'colour'; square: string }
  | { kind: 'route'; from: string; to: string; fewest: number }
  | { kind: 'capture'; piece: Rider; from: string; pawns: string[]; fewest: number }
  /** `answers` holds each checking move as from + to. */
  | { kind: 'checks'; fen: string; answers: string[] }
  | { kind: 'attacked'; fen: string; answers: string[] };

const otherSquares = (random: Random, count: number, not: readonly string[]) =>
  random.shuffle(SQUARES.filter((s) => !not.includes(s))).slice(0, count);

/** Wrong names a beginner mixes up with the right one: same file or same rank. */
function nameChoices(random: Random, square: string): string[] {
  const near = SQUARES.filter((s) => s !== square && (s[0] === square[0] || s[1] === square[1]));
  return random.shuffle([square, ...random.shuffle(near).slice(0, 3)]);
}

function routeRound(random: Random): VisionRound {
  for (;;) {
    const [from, to] = otherSquares(random, 2, []) as [string, string];
    const fewest = fewestMoves('n', from, [to])!;
    if (fewest >= 2 && fewest <= 4) return { kind: 'route', from, to, fewest };
  }
}

const RIDERS: readonly Rider[] = ['n', 'b', 'r'];

function captureRound(random: Random, index: number): VisionRound {
  const piece = RIDERS[index % RIDERS.length]!;
  const count = 3 + Math.min(Math.floor(index / RIDERS.length), 3);
  for (;;) {
    const from = random.pick(SQUARES);
    // Pawns never stand on the first or last rank, and a bishop only reaches its own colour.
    const pool = SQUARES.filter(
      (s) =>
        s !== from &&
        s[1] !== '1' &&
        s[1] !== '8' &&
        (piece !== 'b' || squareColour(s) === squareColour(from)),
    );
    const pawns = random.shuffle(pool).slice(0, count);
    const fewest = fewestMoves(piece, from, pawns);
    if (fewest !== null && fewest <= count + 3)
      return { kind: 'capture', piece, from, pawns, fewest };
  }
}

export const captureFen = (piece: Rider, from: string, pawns: readonly string[]) =>
  `${placement(new Map([[from, piece.toUpperCase()], ...pawns.map((p) => [p, 'p'] as const)]))} w - - 0 1`;

/** A middlegame-like position from random play, the side to move not in check. */
function playedPosition(random: Random): Chess {
  for (;;) {
    const chess = new Chess();
    const plies = 12 + random.int(30);
    for (let i = 0; i < plies && !chess.isGameOver(); i++) chess.move(random.pick(chess.moves()));
    if (!chess.isGameOver() && !chess.inCheck()) return chess;
  }
}

export function checkingMoves(chess: Chess): string[] {
  const out = new Set<string>();
  for (const move of chess.moves({ verbose: true }))
    if (move.san.includes('+') || move.san.includes('#')) out.add(move.from + move.to);
  return [...out];
}

/** The side to move's pieces, king left out, that the opponent could take if it were their turn. */
export function attackedPieces(chess: Chess): string[] {
  const [board, turn, castling] = chess.fen().split(' ');
  const own: Color = turn === 'w' ? 'w' : 'b';
  const flipped = new Chess(`${board} ${own === 'w' ? 'b' : 'w'} ${castling} - 0 1`);
  const taken = new Set(flipped.moves({ verbose: true }).map((m) => m.to as string));
  return SQUARES.filter((s) => {
    const piece = chess.get(s as Square);
    return piece?.color === own && piece.type !== 'k' && taken.has(s);
  });
}

function positionRound(random: Random, kind: 'checks' | 'attacked'): VisionRound {
  for (;;) {
    const chess = playedPosition(random);
    const answers = kind === 'checks' ? checkingMoves(chess) : attackedPieces(chess);
    if (answers.length >= 1 && answers.length <= 4) return { kind, fen: chess.fen(), answers };
  }
}

/** Round `index` of a run: games grow harder as the run goes on where they can. */
export function visionRound(game: VisionGameId, random: Random, index: number): VisionRound {
  switch (game) {
    case 'find-square':
      return { kind: 'find', square: random.pick(SQUARES) };
    case 'name-square': {
      const square = random.pick(SQUARES);
      return { kind: 'name', square, choices: nameChoices(random, square) };
    }
    case 'square-colour':
      return { kind: 'colour', square: random.pick(SQUARES) };
    case 'knight-route':
      return routeRound(random);
    case 'capture-pawns':
      return captureRound(random, index);
    case 'find-checks':
      return positionRound(random, 'checks');
    case 'attacked-pieces':
      return positionRound(random, 'attacked');
  }
}
