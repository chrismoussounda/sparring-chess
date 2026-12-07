import { gradeTry, scoreLesson, type Lesson, type TryStep } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  advance,
  canAdvance,
  canMove,
  currentStep,
  play,
  reveal,
  runOver,
  solutionOf,
  startRun,
  stepMarks,
  takeHint,
} from './run.js';

const FEN = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
const text = { en: 'x', fr: 'x' };

const lesson: Lesson = {
  id: 'test',
  unit: 'checkmate',
  kind: 'lesson',
  title: text,
  steps: [
    { kind: 'show', fen: FEN, text },
    { kind: 'try', fen: FEN, goal: 'check' },
    { kind: 'try', fen: FEN, goal: 'moves', moves: ['a1a7'] },
  ],
};

const drills: Lesson = {
  id: 'test-drills',
  unit: 'checkmate',
  kind: 'drills',
  title: text,
  steps: [
    { kind: 'try', fen: FEN, goal: 'check' },
    { kind: 'try', fen: FEN, goal: 'check' },
  ],
};

describe('lesson run', () => {
  it('walks a lesson, keeping the first answer of each try', () => {
    let run = startRun();
    expect(currentStep(lesson, run)?.kind).toBe('show');
    expect(canMove(lesson, run)).toBe(false);
    expect(canAdvance(lesson, run)).toBe(true);
    run = advance(lesson, run);

    run = play(lesson, run, 'a1a2');
    expect(run.played?.feedback.kind).toBe('no-check');
    expect(canMove(lesson, run)).toBe(true);
    expect(canAdvance(lesson, run)).toBe(false);
    expect(advance(lesson, run)).toBe(run);

    run = play(lesson, run, 'a1a8');
    expect(run.played?.feedback.kind).toBe('right');
    expect(run.answers).toEqual([{ idx: 1, uci: 'a1a2', hints: 0 }]);
    expect(canMove(lesson, run)).toBe(false);
    expect(play(lesson, run, 'a1a7')).toBe(run);
    run = advance(lesson, run);
    expect(run.played).toBeNull();

    run = play(lesson, run, 'a1a7');
    run = advance(lesson, run);
    expect(runOver(lesson, run)).toBe(true);
    expect(scoreLesson(lesson, run.answers)).toMatchObject({ right: 1, total: 2, passed: true });
  });

  it('counts the hints taken before the first answer, at most five', () => {
    let run = advance(lesson, startRun());
    for (let i = 0; i < 7; i++) run = takeHint(run);
    run = play(lesson, run, 'a1a8');
    expect(run.answers[0]?.hints).toBe(5);
    run = advance(lesson, run);
    expect(run.hints).toBe(0);
  });

  it('gives drills one go and shows the answer after a miss', () => {
    let run = play(drills, startRun(), 'e1e2');
    expect(run.revealed).toBe(true);
    expect(canMove(drills, run)).toBe(false);
    expect(play(drills, run, 'a1a8')).toBe(run);
    run = advance(drills, run);
    run = play(drills, run, 'a1a8');
    expect(run.revealed).toBe(false);
    run = advance(drills, run);
    expect(scoreLesson(drills, run.answers)).toMatchObject({ right: 1, total: 2, passed: true });
  });

  it('counts a shown answer as a miss', () => {
    let run = advance(lesson, startRun());
    run = reveal(lesson, run);
    expect(run.answers).toEqual([{ idx: 1, uci: null, hints: 0 }]);
    expect(canAdvance(lesson, run)).toBe(true);
    expect(reveal(lesson, run)).toBe(run);
  });

  it('finds a move that meets the goal', () => {
    const check = lesson.steps[1] as TryStep;
    const uci = solutionOf(check);
    expect(uci && gradeTry(check, uci).kind).toBe('right');
    expect(solutionOf(lesson.steps[2] as TryStep)).toBe('a1a7');
  });

  it('marks each step done, missed, current or still to come', () => {
    let run = startRun();
    expect(stepMarks(lesson, run)).toEqual(['current', 'todo', 'todo']);
    run = advance(lesson, run);
    run = play(lesson, run, 'a1a2');
    run = play(lesson, run, 'a1a8');
    run = advance(lesson, run);
    expect(stepMarks(lesson, run)).toEqual(['done', 'missed', 'current']);
    run = advance(lesson, play(lesson, run, 'a1a7'));
    expect(stepMarks(lesson, run)).toEqual(['done', 'missed', 'done']);
    run = advance(drills, reveal(drills, startRun()));
    expect(stepMarks(drills, run)).toEqual(['missed', 'current']);
  });

  it('marks a drill answered right after a hint as missed, but not a lesson try', () => {
    const hinted = (l: Lesson) =>
      advance(l, play(l, takeHint(l === drills ? startRun() : advance(l, startRun())), 'a1a8'));
    expect(stepMarks(drills, hinted(drills))).toEqual(['missed', 'current']);
    expect(stepMarks(lesson, hinted(lesson))).toEqual(['done', 'done', 'current']);
  });
});
