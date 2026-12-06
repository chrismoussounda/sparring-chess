import { PLACEMENT_QUESTIONS, scorePlacement } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { answer, currentQuestion, sessionOver, startSession, toInput } from './session.js';

describe('placement session', () => {
  it('asks the questions in order and ends at the first miss', () => {
    let session = startSession(PLACEMENT_QUESTIONS, false);
    expect(currentQuestion(session)?.id).toBe('rook-move');
    session = answer(session, 'a1a6', 2000);
    expect(currentQuestion(session)?.id).toBe('knight-move');
    session = answer(session, 'b1c3', 3000);
    expect(session.right).toEqual([true, false]);
    expect(sessionOver(session)).toBe(true);
    expect(currentQuestion(session)).toBeNull();
    expect(answer(session, 'b1d2', 1)).toBe(session);
    expect(scorePlacement(toInput(session))?.passed).toBe(0);
  });

  it('skips the basics and counts "I don\'t know" as a miss', () => {
    let session = startSession(PLACEMENT_QUESTIONS, true);
    expect(currentQuestion(session)?.skill).toBe('check');
    session = answer(session, null, 5000);
    expect(sessionOver(session)).toBe(true);
    expect(scorePlacement(toInput(session))?.passed).toBe(2);
  });
});
