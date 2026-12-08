import { describe, expect, it } from 'vitest';
import { LESSONS } from '../lessons/index.js';
import { threeLink } from './three.js';

const moment = (missedMotifs: string[], allowedMotifs: string[] = []) => ({
  ply: 12,
  missedMotifs,
  allowedMotifs,
});

describe('threeLink', () => {
  it('sends a missed free piece to taking free pieces, an allowed one to saving yours', () => {
    expect(threeLink(moment(['hangingPiece']))).toEqual({ kind: 'lesson', id: 'free-pieces' });
    expect(threeLink(moment([], ['hangingPiece']))).toEqual({
      kind: 'lesson',
      id: 'save-your-piece',
    });
  });

  it('prefers what the player missed over what the move allowed', () => {
    expect(threeLink(moment(['fork'], ['hangingPiece']))).toEqual({
      kind: 'lesson',
      id: 'knight-fork',
    });
  });

  it('falls back to puzzles on the theme, then to the move', () => {
    expect(threeLink(moment(['crushing', 'deflection']))).toEqual({
      kind: 'puzzles',
      theme: 'deflection',
    });
    expect(threeLink(moment(['crushing']))).toEqual({ kind: 'review', ply: 12 });
  });

  it('links only lessons that exist', () => {
    const ids = new Set(LESSONS.map((l) => l.id));
    const motifs = ['hangingPiece', 'fork', 'pin', 'skewer', 'backRankMate', 'mate', 'promotion'];
    for (const m of motifs) {
      for (const link of [threeLink(moment([m])), threeLink(moment([], [m]))]) {
        expect(link.kind === 'lesson' && ids.has(link.id)).toBe(true);
      }
    }
  });
});
