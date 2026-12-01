import { describe, expect, it } from 'vitest';
import { pgnMoves, unreachableMoves } from './repertoire.js';
import { STARTER_REPERTOIRES } from './starters.js';

const sanTokens = (pgn: string) =>
  pgn
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/[()*]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

describe('STARTER_REPERTOIRES', () => {
  it.each(STARTER_REPERTOIRES)('$id has only legal moves, each once', ({ color, pgn }) => {
    expect(pgnMoves(color, pgn)).toHaveLength(sanTokens(pgn).length);
  });

  it.each(STARTER_REPERTOIRES)('$id plays one move per own position', ({ color, pgn }) => {
    const own = pgnMoves(color, pgn).filter((move) => move.own);
    expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
  });

  it('lets the Black starters share one repertoire', () => {
    const black = STARTER_REPERTOIRES.filter((s) => s.color === 'black' && s.id !== 'open-game');
    const moves = black.flatMap((s) => pgnMoves('black', s.pgn));
    const own = moves.filter((move) => move.own);
    expect(new Set(own.map((move) => move.position)).size).toBe(own.length);
    expect(unreachableMoves(moves)).toEqual([]);
  });
});
