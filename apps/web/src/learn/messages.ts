import type { Language, Lesson, TryFeedback } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { currentStep, type LessonRun } from './run.js';

export type Tone = 'plain' | 'right' | 'wrong';

export interface StepMessage {
  prompt: string;
  feedback: string | null;
  tone: Tone;
  hint: string | null;
}

export function feedbackText(t: TFunction, feedback: TryFeedback) {
  return feedback.kind === 'hangs'
    ? t('learn.feedback.hangs', { square: feedback.square })
    : t(`learn.feedback.${feedback.kind}`);
}

export function stepMessage(
  t: TFunction,
  language: Language,
  lesson: Lesson,
  run: LessonRun,
): StepMessage | null {
  const step = currentStep(lesson, run);
  if (!step) return null;
  if (step.kind === 'show')
    return { prompt: step.text[language], feedback: null, tone: 'plain', hint: null };
  const prompt = step.text?.[language] ?? t(`learn.goals.${step.goal}`);
  const hint = run.hints > 0 ? (step.hint?.[language] ?? t('learn.hintCircle')) : null;
  const played = run.played?.feedback;
  if (played?.kind === 'right') {
    if (lesson.kind === 'drills' && run.hints > 0)
      return { prompt, feedback: t('learn.feedback.rightHinted'), tone: 'plain', hint };
    return { prompt, feedback: t('learn.feedback.right'), tone: 'right', hint };
  }
  if (run.revealed) {
    const shown = t('learn.answerShown');
    return {
      prompt,
      feedback: played ? `${feedbackText(t, played)} ${shown}` : shown,
      tone: 'wrong',
      hint,
    };
  }
  if (played)
    return {
      prompt,
      feedback: `${feedbackText(t, played)} ${t('learn.tryAgain')}`,
      tone: 'wrong',
      hint,
    };
  return { prompt, feedback: null, tone: 'plain', hint };
}
