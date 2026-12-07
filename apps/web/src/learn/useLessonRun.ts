import { isPromotionMove, type Lesson, type LessonAttemptInput } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Chess, type Square } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { postLessonAttempt } from './api.js';
import {
  advance,
  currentStep,
  play,
  reveal,
  runOver,
  startRun,
  takeHint,
  type LessonRun,
} from './run.js';

const MAX_MS = 3_600_000;

export function useLessonRun(lesson: Lesson) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState<LessonRun>(startRun);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const startedAt = useRef(0);
  const over = runOver(lesson, run);
  const save = useMutation({
    mutationFn: (input: LessonAttemptInput) => postLessonAttempt(lesson.id, input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['learn'] }),
  });
  const { mutate } = save;

  const input = (): LessonAttemptInput => ({
    answers: run.answers,
    ms: Math.min(Math.round(performance.now() - startedAt.current), MAX_MS),
  });

  useEffect(() => {
    startedAt.current = performance.now();
  }, []);

  useEffect(() => {
    if (over) mutate(input());
    // Sent once, when the last step is left.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over, mutate]);

  const move = (from: string, to: string, piece?: string) => {
    const step = currentStep(lesson, run);
    if (!step) return;
    if (!piece && isPromotionMove(new Chess(step.fen), from as Square, to as Square)) {
      setPromotion({ from, to });
      return;
    }
    setPromotion(null);
    setRun((r) => play(lesson, r, from + to + (piece ?? '')));
  };

  return {
    run,
    over,
    promotion,
    move,
    cancelPromotion: () => setPromotion(null),
    hint: () => setRun(takeHint),
    reveal: () => setRun((r) => reveal(lesson, r)),
    next: () => setRun((r) => advance(lesson, r)),
    restart: () => {
      save.reset();
      startedAt.current = performance.now();
      setRun(startRun());
    },
    result: save.data ?? null,
    saving: save.isPending,
    saveFailed: save.isError,
    retrySave: () => mutate(input()),
  };
}
