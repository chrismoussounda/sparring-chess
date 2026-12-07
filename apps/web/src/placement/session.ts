import {
  BASICS,
  gradeAnswer,
  PLACEMENT_MAX_MS,
  PLACEMENT_VERSION,
  placementOver,
  type PlacementAnswer,
  type PlacementInput,
  type PlacementQuestion,
} from '@sparring/shared';
import { Chess } from 'chess.js';

export interface PlacementSession {
  knowsMoves: boolean;
  asked: readonly PlacementQuestion[];
  answers: PlacementAnswer[];
  right: boolean[];
}

export function startSession(
  questions: readonly PlacementQuestion[],
  knowsMoves: boolean,
): PlacementSession {
  return {
    knowsMoves,
    asked: knowsMoves ? questions.filter((q) => !BASICS.includes(q.skill)) : questions,
    answers: [],
    right: [],
  };
}

export const currentQuestion = (session: PlacementSession) =>
  sessionOver(session) ? null : (session.asked[session.answers.length] ?? null);

export const sessionOver = (session: PlacementSession) =>
  placementOver(session.asked, session.right);

export function answer(session: PlacementSession, uci: string | null, ms: number) {
  const question = currentQuestion(session);
  if (!question) return session;
  return {
    ...session,
    answers: [
      ...session.answers,
      { id: question.id, uci, ms: Math.min(Math.round(ms), PLACEMENT_MAX_MS) },
    ],
    right: [...session.right, uci !== null && gradeAnswer(question, uci)],
  };
}

export const toInput = (session: PlacementSession): PlacementInput => ({
  version: PLACEMENT_VERSION,
  knowsMoves: session.knowsMoves,
  answers: session.answers,
});

export function shownAnswer(question: PlacementQuestion): string | null {
  return (
    new Chess(question.fen)
      .moves({ verbose: true })
      .map((m) => m.from + m.to)
      .find((uci) => gradeAnswer(question, uci)) ?? null
  );
}
