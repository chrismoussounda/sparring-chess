import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  gradeAnswer,
  PLACEMENT_QUESTIONS,
  PLACEMENT_SKILLS,
  PLACEMENT_VERSION,
  placementOver,
  placementQuestions,
  placementResultOf,
  scorePlacement,
  type PlacementAnswer,
  type PlacementInput,
  type PlacementQuestion,
} from './placement.js';

function legalMoves(question: PlacementQuestion) {
  return new Chess(question.fen)
    .moves({ verbose: true })
    .map((m) => m.from + m.to + (m.promotion ?? ''));
}

function rightAnswer(question: PlacementQuestion): string {
  const uci = legalMoves(question).find((m) => gradeAnswer(question, m));
  if (!uci) throw new Error(`${question.id} has no answer`);
  return uci;
}

const wrongAnswer = (question: PlacementQuestion) =>
  legalMoves(question).find((m) => !gradeAnswer(question, m))!;

const answer = (question: PlacementQuestion, uci: string | null): PlacementAnswer => ({
  id: question.id,
  uci,
  ms: 4000,
});

describe('placement questions', () => {
  it('has two playable positions per skill, in skill order', () => {
    expect(PLACEMENT_QUESTIONS.map((q) => q.skill)).toEqual(
      PLACEMENT_SKILLS.flatMap((s) => [s, s]),
    );
    expect(new Set(PLACEMENT_QUESTIONS.map((q) => q.id)).size).toBe(PLACEMENT_QUESTIONS.length);
    for (const question of PLACEMENT_QUESTIONS) {
      const chess = new Chess(question.fen);
      expect(chess.isGameOver(), question.id).toBe(false);
      expect(chess.inCheck(), question.id).toBe(false);
      expect(rightAnswer(question), question.id).toBeTruthy();
      expect(wrongAnswer(question), question.id).toBeTruthy();
    }
  });

  it('lists only legal moves, and the marked square is where they go', () => {
    for (const question of PLACEMENT_QUESTIONS.filter((q) => q.goal === 'moves')) {
      const legal = legalMoves(question);
      for (const uci of question.moves!) expect(legal, question.id).toContain(uci);
      if (question.target)
        expect(question.moves!.every((m) => m.slice(2, 4) === question.target)).toBe(true);
    }
  });

  it('grades check and mate by the position, not one listed move', () => {
    const queenCheck = PLACEMENT_QUESTIONS.find((q) => q.id === 'queen-check')!;
    expect(gradeAnswer(queenCheck, 'd1a4')).toBe(true);
    expect(gradeAnswer(queenCheck, 'd1h5')).toBe(true);
    expect(gradeAnswer(queenCheck, 'd1d2')).toBe(false);
    const backRank = PLACEMENT_QUESTIONS.find((q) => q.id === 'back-rank-mate')!;
    expect(gradeAnswer(backRank, 'a1a8')).toBe(true);
    expect(gradeAnswer(backRank, 'a1a7')).toBe(false);
  });

  it('refuses an illegal move', () => {
    const rook = PLACEMENT_QUESTIONS[0]!;
    expect(gradeAnswer(rook, 'a1b2')).toBe(false);
    expect(gradeAnswer(rook, 'h8h7')).toBe(false);
  });

  it('skips the basics for a player who knows how the pieces move', () => {
    expect(placementQuestions(false)).toHaveLength(12);
    expect(placementQuestions(true).map((q) => q.skill)[0]).toBe('check');
  });

  it('ends at the first miss or the last question', () => {
    const asked = placementQuestions(false);
    expect(placementOver(asked, [true, true])).toBe(false);
    expect(placementOver(asked, [true, false])).toBe(true);
    expect(
      placementOver(
        asked,
        asked.map(() => true),
      ),
    ).toBe(true);
  });
});

describe('scorePlacement', () => {
  const input = (knowsMoves: boolean, answers: PlacementAnswer[]): PlacementInput => ({
    version: PLACEMENT_VERSION,
    knowsMoves,
    answers,
  });

  it('places a player who gets everything right at the top', () => {
    const answers = PLACEMENT_QUESTIONS.map((q) => answer(q, rightAnswer(q)));
    expect(scorePlacement(input(false, answers))).toEqual(placementResultOf(6));
  });

  it('stops at the first skill missed', () => {
    const asked = placementQuestions(false);
    const answers = asked.slice(0, 5).map((q) => answer(q, rightAnswer(q)));
    answers.push(answer(asked[5]!, wrongAnswer(asked[5]!)));
    const result = scorePlacement(input(false, answers))!;
    expect(result.passed).toBe(2);
    expect(result.startUnit).toBe('checkmate');
    expect(result.coachLevel).toBe('every');
  });

  it('counts the skipped basics and a "don\'t know" as a miss', () => {
    const asked = placementQuestions(true);
    const answers = [answer(asked[0]!, rightAnswer(asked[0]!)), answer(asked[1]!, null)];
    expect(scorePlacement(input(true, answers))!.passed).toBe(2);
    expect(scorePlacement(input(true, []))!.passed).toBe(2);
    expect(scorePlacement(input(false, []))!.passed).toBe(0);
  });

  it('refuses answers out of order or after a miss', () => {
    const asked = placementQuestions(false);
    expect(scorePlacement(input(false, [answer(asked[1]!, 'b1d2')]))).toBeNull();
    const afterMiss = [answer(asked[0]!, 'a1a2'), answer(asked[1]!, 'b1d2')];
    expect(scorePlacement(input(false, afterMiss))).toBeNull();
  });

  it('raises the engine and puzzle levels with each skill', () => {
    const results = [0, 1, 2, 3, 4, 5, 6].map(placementResultOf);
    for (let i = 1; i < results.length; i++) {
      expect(results[i]!.engineRating).toBeGreaterThan(results[i - 1]!.engineRating);
      expect(results[i]!.puzzleRating).toBeGreaterThan(results[i - 1]!.puzzleRating);
    }
    expect(results[0]!.engineRating).toBe(400);
  });
});
