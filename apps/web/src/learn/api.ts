import type { LearnView, LessonAttemptInput, LessonAttemptResult } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchLearn = async () => (await apiFetch<LearnView>('/learn'))!;

export const postLessonAttempt = async (id: string, input: LessonAttemptInput) =>
  (await apiFetch<LessonAttemptResult>(`/learn/lessons/${encodeURIComponent(id)}/attempt`, {
    method: 'POST',
    body: JSON.stringify(input),
  }))!;
