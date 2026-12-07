import type { Lesson } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { lessonBoard, orientationAt } from './board.js';
import { advance, play, reveal, startRun, takeHint, type LessonRun } from './run.js';

const WHITE = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
const BLACK = 'r3k3/8/8/8/8/8/8/4K3 b - - 0 1';
const text = { en: 'x', fr: 'x' };

const lesson: Lesson = {
  id: 'test',
  unit: 'checkmate',
  kind: 'lesson',
  title: text,
  steps: [
    { kind: 'show', fen: WHITE, text, arrows: [['a1', 'a8']] },
    { kind: 'try', fen: BLACK, goal: 'check' },
    { kind: 'show', fen: WHITE, text },
  ],
};

describe('orientationAt', () => {
  it('turns a show step towards the try after it', () => {
    expect(orientationAt(lesson, 0)).toBe('black');
    expect(orientationAt(lesson, 1)).toBe('black');
  });

  it('keeps a last show step on its own side to move', () => {
    expect(orientationAt(lesson, 2)).toBe('white');
  });
});

describe('lessonBoard', () => {
  it('draws the arrows of a show step and allows no move', () => {
    const board = lessonBoard(lesson, startRun());
    expect(board.fen).toBe(WHITE);
    expect(board.movable).toBeUndefined();
    expect(board.dests.size).toBe(0);
    expect(board.shapes).toEqual([{ orig: 'a1', dest: 'a8', brush: 'green' }]);
  });

  it('lets the side to move play a try', () => {
    const board = lessonBoard(lesson, advance(lesson, startRun()));
    expect(board.movable).toBe('black');
    expect(board.turn).toBe('black');
    expect(board.dests.get('a8')).toContain('a1');
  });

  it('marks a wrong move in red and keeps the try open', () => {
    const run = play(lesson, advance(lesson, startRun()), 'a8a7');
    const board = lessonBoard(lesson, run);
    expect(board.fen).toBe(BLACK);
    expect(board.movable).toBe('black');
    expect(board.shapes).toEqual([{ orig: 'a8', dest: 'a7', brush: 'red' }]);
  });

  it('circles the square a move leaves to be taken', () => {
    const run: LessonRun = {
      ...advance(lesson, startRun()),
      played: { uci: 'a8a5', feedback: { kind: 'hangs', square: 'a5' } },
    };
    expect(lessonBoard(lesson, run).shapes).toContainEqual({ orig: 'a5', brush: 'red' });
  });

  it('circles the piece to move after a hint', () => {
    const run = takeHint(advance(lesson, startRun()));
    expect(lessonBoard(lesson, run).shapes).toEqual([{ orig: 'a8', brush: 'green' }]);
  });

  it('shows the answer as a green arrow and stops the try', () => {
    const board = lessonBoard(lesson, reveal(lesson, advance(lesson, startRun())));
    expect(board.movable).toBeUndefined();
    expect(board.shapes).toHaveLength(1);
    expect(board.shapes[0]).toMatchObject({ orig: 'a8', brush: 'green' });
  });

  it('plays the right move on the board', () => {
    const run = play(lesson, advance(lesson, startRun()), 'a8a1');
    const board = lessonBoard(lesson, run);
    expect(board.fen.startsWith('4k3/8/8/8/8/8/8/r3K3 w')).toBe(true);
    expect(board.lastMove).toEqual(['a8', 'a1']);
    expect(board.check).toBe(true);
    expect(board.movable).toBeUndefined();
  });
});
