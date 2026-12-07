import {
  createRandom,
  visionRound,
  visionSeconds,
  type Random,
  type VisionGameId,
  type VisionScoreInput,
  type VisionScoreResult,
} from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNow } from '../hooks/useNow.js';
import { saveVisionOffline, type Saved } from '../learn/offline.js';
import { flushLearnOutbox, worthRetrying } from '../learn/outbox.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { postVisionScore } from './api.js';
import { nextRound, pick, solved, startRun, type VisionPick, type VisionRun } from './run.js';

export function useVisionGame(game: VisionGameId) {
  const queryClient = useQueryClient();
  const handle = useDevice()?.username;
  const limit = visionSeconds(game) * 1000;
  const random = useRef<Random>(null);
  const [run, setRun] = useState<VisionRun | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'over'>('ready');
  const [startedAt, setStartedAt] = useState(0);
  const now = useNow(phase === 'playing');
  const left =
    phase === 'ready' ? limit : phase === 'over' ? 0 : Math.max(0, limit - (now - startedAt));
  const save = useMutation({
    mutationFn: async (input: VisionScoreInput): Promise<Saved<VisionScoreResult>> => {
      await flushLearnOutbox();
      try {
        return { ...(await postVisionScore(game, input)), queued: false };
      } catch (error) {
        const status = error instanceof ApiError ? error.status : null;
        if (!handle || !worthRetrying(status)) throw error;
        return saveVisionOffline(queryClient, handle, game, input);
      }
    },
    networkMode: 'always',
    onSuccess: (result) => {
      if (!result.queued) void queryClient.invalidateQueries({ queryKey: ['vision'] });
    },
  });
  const { mutate } = save;
  const input = (): VisionScoreInput => ({ score: run?.score ?? 0, ms: limit });

  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = setTimeout(() => setPhase('over'), limit);
    return () => clearTimeout(timer);
  }, [phase, startedAt, limit]);

  useEffect(() => {
    if (phase === 'over') mutate(input());
    // Sent once, when time runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, mutate]);

  const start = () => {
    save.reset();
    random.current = createRandom(Date.now());
    setRun(startRun(visionRound(game, random.current, 0)));
    setStartedAt(performance.now());
    setPhase('playing');
  };

  const choose = (choice: VisionPick) => {
    if (!run || phase !== 'playing' || !random.current) return;
    const after = pick(run, choice);
    setRun(
      solved(after) === null
        ? after
        : nextRound(after, visionRound(game, random.current, after.index + 1)),
    );
  };

  return {
    run,
    playing: phase === 'playing',
    over: phase === 'over',
    left,
    limit,
    start,
    choose,
    result: save.data ?? null,
    saving: save.isPending,
    saveFailed: save.isError,
    retrySave: () => mutate(input()),
  };
}
