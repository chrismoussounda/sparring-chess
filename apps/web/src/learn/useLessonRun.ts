import {
  isPromotionMove,
  type Lesson,
  type LessonAttemptInput,
  type LessonAttemptResult,
} from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Chess, type Square } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { postLessonAttempt } from './api.js';
import { saveLessonOffline, type Saved } from './offline.js';
import { flushLearnOutbox, worthRetrying } from './outbox.js';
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
  const handle = useDevice()?.username;
  const [run, setRun] = useState<LessonRun>(startRun);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const startedAt = useRef(0);
  // Sent live and kept when the run is queued, so a run whose answer was lost counts once.
  const syncId = useRef(crypto.randomUUID());
  const over = runOver(lesson, run);
  const save = useMutation({
    mutationFn: async (input: LessonAttemptInput): Promise<Saved<LessonAttemptResult>> => {
      // Older runs queued offline first: one of them may be what opens this lesson.
      await flushLearnOutbox();
      try {
        return { ...(await postLessonAttempt(lesson.id, input)), queued: false };
      } catch (error) {
        const status = error instanceof ApiError ? error.status : null;
        if (!handle || !worthRetrying(status)) throw error;
        return saveLessonOffline(queryClient, handle, lesson, input);
      }
    },
    networkMode: 'always',
    onSuccess: (result) => {
      if (!result.queued) void queryClient.invalidateQueries({ queryKey: ['learn'] });
    },
  });
  const { mutate } = save;

  const input = (): LessonAttemptInput => ({
    answers: run.answers,
    ms: Math.min(Math.round(performance.now() - startedAt.current), MAX_MS),
    syncId: syncId.current,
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
      syncId.current = crypto.randomUUID();
      setRun(startRun());
    },
    result: save.data ?? null,
    saving: save.isPending,
    saveFailed: save.isError,
    retrySave: () => mutate(input()),
  };
}
