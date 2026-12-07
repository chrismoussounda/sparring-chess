import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LESSONS, lessonById } from './content.js';
import {
  gradeTry,
  hangingSquares,
  LESSON_UNITS,
  lessonStatuses,
  nextLesson,
  scoreLesson,
  tryIndexes,
  unitStatus,
  type Lesson,
  type LessonAnswer,
  type TryStep,
} from './types.js';
import { learnView, lessonRecords, withLessonRun } from './view.js';

const legalMoves = (fen: string) =>
  new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''));

const tries = (lesson: Lesson) =>
  tryIndexes(lesson).map((idx) => ({ idx, step: lesson.steps[idx] as TryStep }));

const allTries = LESSONS.flatMap((lesson) =>
  tries(lesson).map(({ idx, step }) => ({ name: `${lesson.id} ${idx}`, step })),
);

function sideNotToMoveInCheck(fen: string): boolean {
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  return new Chess(parts.join(' ')).inCheck();
}

function rightAnswer(step: TryStep): string {
  const uci = legalMoves(step.fen).find((m) => gradeTry(step, m).kind === 'right');
  if (!uci) throw new Error(`${step.fen} has no right answer`);
  return uci;
}

describe('lesson content', () => {
  it('has unique ids and drills of five positions closing every unit', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const unit of LESSON_UNITS) {
      const inUnit = LESSONS.filter((l) => l.unit === unit);
      expect(inUnit.filter((l) => l.kind === 'lesson').length, unit).toBeGreaterThan(0);
      const drills = inUnit.filter((l) => l.kind === 'drills');
      expect(drills.map((l) => l.id)).toEqual([`${unit}-drills`]);
      expect(drills[0]!.steps.every((s) => s.kind === 'try')).toBe(true);
      expect(drills[0]!.steps).toHaveLength(5);
      expect(inUnit.at(-1)!.kind).toBe('drills');
    }
  });

  it('puts every position on the board legally', () => {
    for (const lesson of LESSONS) {
      for (const [i, step] of lesson.steps.entries()) {
        const name = `${lesson.id} ${i}`;
        expect(() => new Chess(step.fen), name).not.toThrow();
        expect(sideNotToMoveInCheck(step.fen), name).toBe(false);
        if (step.kind === 'try') {
          expect(new Chess(step.fen).isGameOver(), name).toBe(false);
        }
      }
    }
  });

  it('grades every listed move right', () => {
    for (const { name, step } of allTries.filter((t) => t.step.goal === 'moves')) {
      expect(step.moves?.length, name).toBeGreaterThan(0);
      const legal = legalMoves(step.fen);
      for (const uci of step.moves!) {
        expect(legal, `${name} ${uci}`).toContain(uci);
        expect(gradeTry(step, uci), `${name} ${uci}`).toEqual({ kind: 'right' });
      }
    }
  });

  it('has a right and a wrong move for every try', () => {
    for (const { name, step } of allTries) {
      expect(() => rightAnswer(step), name).not.toThrow();
      const wrong = legalMoves(step.fen).filter((m) => gradeTry(step, m).kind !== 'right');
      expect(wrong.length, name).toBeGreaterThan(0);
    }
  });

  it('finds lessons by id', () => {
    expect(lessonById('pin')?.unit).toBe('pins');
    expect(lessonById('nope')).toBeUndefined();
  });
});

describe('gradeTry', () => {
  const step = (goal: TryStep['goal'], fen: string, moves?: string[]): TryStep => ({
    kind: 'try',
    fen,
    goal,
    ...(moves && { moves }),
  });

  it('says why a move is not right', () => {
    const mate = step('mate', '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1');
    expect(gradeTry(mate, 'f1f8')).toEqual({ kind: 'right' });
    expect(gradeTry(mate, 'f1h3')).toEqual({ kind: 'not-mate' });
    expect(gradeTry(mate, 'f1f2')).toEqual({ kind: 'no-check' });
    expect(gradeTry(mate, 'f1a2')).toEqual({ kind: 'illegal' });
    const check = step('check', '3k4/8/8/8/8/8/8/R5K1 w - - 0 1');
    expect(gradeTry(check, 'a1d1')).toEqual({ kind: 'right' });
    expect(gradeTry(check, 'a1b1')).toEqual({ kind: 'no-check' });
  });

  it('names the piece left to be taken', () => {
    const safe = step('safe', '6k1/5ppp/8/8/8/2n5/5PPP/1R4K1 w - - 0 1');
    expect(gradeTry(safe, 'b1b8')).toEqual({ kind: 'right' });
    expect(gradeTry(safe, 'b1d1')).toEqual({ kind: 'hangs', square: 'd1' });
    const moves = step('moves', '6k1/5ppp/8/8/2n1q3/8/3N1PPP/6K1 w - - 0 1', ['d2e4']);
    expect(gradeTry(moves, 'd2b1')).toEqual({ kind: 'hangs', square: 'b1' });
    expect(gradeTry(moves, 'd2f3')).toEqual({ kind: 'wrong' });
  });
});

describe('hangingSquares', () => {
  it('counts undefended pieces and pieces attacked by cheaper ones, dearest first', () => {
    const chess = new Chess('4k3/8/8/2p1n3/1R1N4/8/4P3/4K3 w - - 0 1');
    expect(hangingSquares(chess, 'w')).toEqual(['b4', 'd4']);
    expect(hangingSquares(new Chess('4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1'), 'b')).toEqual(['e5']);
    expect(hangingSquares(new Chess('4k3/3p4/4n3/8/3N4/8/8/4K3 w - - 0 1'), 'b')).toEqual([]);
  });
});

describe('scoreLesson', () => {
  const lesson = lessonById('pieces-drills')!;
  const right = (): LessonAnswer[] =>
    tries(lesson).map(({ idx, step }) => ({ idx, uci: rightAnswer(step), hints: 0 }));

  it('passes drills with all but one right', () => {
    expect(scoreLesson(lesson, right())).toMatchObject({ right: 5, total: 5, passed: true });
    const one = right().map((a, i) => (i === 2 ? { ...a, uci: null } : a));
    expect(scoreLesson(lesson, one)).toMatchObject({ right: 4, passed: true });
    const two = one.map((a, i) => (i === 0 ? { ...a, uci: 'g1h1' } : a));
    expect(scoreLesson(lesson, two)).toMatchObject({ right: 3, passed: false });
  });

  it('does not count a hinted drill answer as right', () => {
    const hinted = right().map((a, i) => (i < 2 ? { ...a, hints: 1 } : a));
    expect(scoreLesson(lesson, hinted)).toMatchObject({ right: 3, total: 5, passed: false });
    expect(scoreLesson(lesson, hinted)?.answers[0]).toMatchObject({ right: true, hints: 1 });
  });

  it('passes a lesson whatever the score', () => {
    const rook = lessonById('rook-and-bishop')!;
    const answers = tries(rook).map(({ idx }) => ({ idx, uci: null, hints: 1 }));
    expect(scoreLesson(rook, answers)).toMatchObject({ right: 0, passed: true });
  });

  it('refuses a run that is not whole or not in order', () => {
    expect(scoreLesson(lesson, right().slice(1))).toBeNull();
    expect(scoreLesson(lesson, right().reverse())).toBeNull();
  });
});

describe('lessonStatuses', () => {
  const pass = (...ids: string[]) => ids.map((lessonId) => ({ lessonId, passed: true }));

  it('opens the units up to the start unit', () => {
    const statuses = lessonStatuses(LESSONS, [], 'checkmate');
    expect(unitStatus('pieces', LESSONS, statuses)).toBe('open');
    expect(unitStatus('checkmate', LESSONS, statuses)).toBe('open');
    expect(unitStatus('mate-patterns', LESSONS, statuses)).toBe('locked');
    expect(statuses.get('back-rank')).toBe('locked');
    expect(nextLesson(LESSONS, statuses, 'checkmate')).toBe('check');
  });

  it('opens the next unit once the drills before it pass', () => {
    const statuses = lessonStatuses(LESSONS, pass('pieces-drills'), 'pieces');
    expect(unitStatus('pieces', LESSONS, statuses)).toBe('passed');
    expect(statuses.get('rook-and-bishop')).toBe('open');
    expect(unitStatus('checkmate', LESSONS, statuses)).toBe('open');
    expect(unitStatus('mate-patterns', LESSONS, statuses)).toBe('locked');
    expect(nextLesson(LESSONS, statuses, 'pieces')).toBe('check');
  });

  it('keeps a unit open once one of its lessons was tried', () => {
    const statuses = lessonStatuses(LESSONS, [{ lessonId: 'back-rank', passed: false }], 'pieces');
    expect(statuses.get('back-rank')).toBe('open');
    expect(unitStatus('mate-patterns', LESSONS, statuses)).toBe('open');
    expect(unitStatus('checkmate', LESSONS, statuses)).toBe('locked');
  });

  it('comes back to the units before the start once the rest is passed', () => {
    const rest = pass(...LESSONS.filter((l) => l.unit !== 'pieces').map((l) => l.id));
    const statuses = lessonStatuses(LESSONS, rest, 'checkmate');
    expect(nextLesson(LESSONS, statuses, 'checkmate')).toBe('rook-and-bishop');
  });

  it('suggests nothing once every unit is passed', () => {
    const all = pass(...LESSONS.map((l) => l.id));
    expect(nextLesson(LESSONS, lessonStatuses(LESSONS, all, 'pieces'), 'pieces')).toBeNull();
  });
});

describe('learn view', () => {
  it('gives back the records it was built from', () => {
    const records = [
      { lessonId: 'rook-and-bishop', passed: true, best: 2 },
      { lessonId: 'pieces-drills', passed: false, best: 0 },
    ];
    const view = learnView(records, 'pieces');
    expect(lessonRecords(view)).toEqual(records);
    expect(view.units[0]!.lessons[0]).toMatchObject({ status: 'passed', best: 2 });
    expect(view.units[1]!.status).toBe('locked');
  });

  it('adds a run as the server records it: best kept, a pass never lost', () => {
    const start = learnView([], 'pieces');
    const failed = withLessonRun(start, 'pieces-drills', { right: 3, passed: false });
    expect(failed.units[0]!.lessons.at(-1)).toMatchObject({ status: 'open', best: 3 });
    expect(failed.units[1]!.status).toBe('locked');

    const passed = withLessonRun(failed, 'pieces-drills', { right: 4, passed: true });
    expect(passed.units[0]!.status).toBe('passed');
    expect(passed.units[1]!.status).toBe('open');
    expect(passed.next).toBe('check');

    const worse = withLessonRun(passed, 'pieces-drills', { right: 1, passed: false });
    expect(worse.units[0]!.lessons.at(-1)).toMatchObject({ status: 'passed', best: 4 });
  });
});
