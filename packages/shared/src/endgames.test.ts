import { describe, expect, it } from 'vitest';
import { isValidFen } from './chess/game.js';
import {
  ENDGAME_CHAPTERS,
  ENDGAME_LESSONS,
  HOLD_MOVES,
  endgameLesson,
  keepsGoal,
  lessonFinished,
  lessonSide,
} from './endgames.js';
import { LOCAL_TABLEBASE_MAX_PIECES, pieceCount } from './tablebase.js';

describe('ENDGAME_LESSONS', () => {
  it('holds legal positions the local tablebase covers, with unique ids', () => {
    expect(new Set(ENDGAME_LESSONS.map((l) => l.id)).size).toBe(ENDGAME_LESSONS.length);
    for (const lesson of ENDGAME_LESSONS) {
      expect(isValidFen(lesson.fen), lesson.id).toBe(true);
      expect(pieceCount(lesson.fen), lesson.id).toBeLessThanOrEqual(LOCAL_TABLEBASE_MAX_PIECES);
      expect(lessonFinished(lesson, lesson.fen, 0), lesson.id).toBe(false);
    }
  });

  it('has lessons in every chapter, in chapter order', () => {
    const chapters = ENDGAME_LESSONS.map((l) => ENDGAME_CHAPTERS.indexOf(l.chapter));
    expect(chapters).toEqual([...chapters].sort((a, b) => a - b));
    expect(new Set(chapters).size).toBe(ENDGAME_CHAPTERS.length);
  });

  it('is written in English and French', () => {
    for (const lesson of ENDGAME_LESSONS) {
      for (const text of [lesson.text.en, lesson.text.fr]) {
        expect(text.title && text.goal && text.method, lesson.id).toBeTruthy();
      }
      expect(lesson.text.fr.method).not.toBe(lesson.text.en.method);
    }
  });
});

describe('lessons', () => {
  it('finds a lesson and the side the player takes', () => {
    expect(lessonSide(endgameLesson('philidor')!)).toBe('black');
    expect(lessonSide(endgameLesson('lucena')!)).toBe('white');
    expect(endgameLesson('nope')).toBeUndefined();
  });

  it('keeps a win only with a winning move and a draw with anything but a loss', () => {
    expect(keepsGoal('win', 'win')).toBe(true);
    expect(keepsGoal('win', 'cursed-win')).toBe(false);
    expect(keepsGoal('draw', 'draw')).toBe(true);
    expect(keepsGoal('draw', 'blessed-loss')).toBe(true);
    expect(keepsGoal('draw', 'win')).toBe(true);
    expect(keepsGoal('draw', 'loss')).toBe(false);
  });

  it('knows when each kind of task is done', () => {
    const mate = endgameLesson('rook-mate')!;
    expect(lessonFinished(mate, '4k3/8/4K3/8/8/8/8/R7 w - - 0 1', 3)).toBe(false);
    expect(lessonFinished(mate, 'R3k3/8/4K3/8/8/8/8/8 b - - 1 1', 4)).toBe(true);

    const promote = endgameLesson('square-rule')!;
    expect(lessonFinished(promote, '5Q2/8/8/8/8/k7/8/7K b - - 0 4', 4)).toBe(true);
    expect(lessonFinished(promote, '8/5P2/8/8/8/k7/8/7K b - - 0 3', 3)).toBe(false);

    const bare = endgameLesson('rook-vs-pawn')!;
    expect(lessonFinished(bare, '8/8/2k5/8/8/8/8/K5R1 b - - 0 2', 2)).toBe(true);

    const hold = endgameLesson('philidor')!;
    expect(lessonFinished(hold, hold.fen, HOLD_MOVES - 1)).toBe(false);
    expect(lessonFinished(hold, hold.fen, HOLD_MOVES)).toBe(true);
    // The rook pawn is gone: two bare kings is a draw at once.
    expect(lessonFinished(endgameLesson('rook-pawn')!, '7k/8/8/8/8/6K1/8/8 w - - 0 3', 2)).toBe(
      true,
    );
  });
});
