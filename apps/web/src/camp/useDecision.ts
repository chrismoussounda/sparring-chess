import { CAMP_MAX_TIME_MS, pickLanguage } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDevice } from '../players/device.js';
import { campApi } from './api.js';
import { PROGRAMS_KEY } from './usePrograms.js';

export function useDecision(id: string) {
  const { i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const handle = useDevice()?.username;
  const queryClient = useQueryClient();
  const [round, setRound] = useState(0);
  const [hinted, setHinted] = useState(false);
  const askedAt = useRef(0);
  const query = useQuery({
    queryKey: ['camp', 'decision', handle, id, language, round],
    queryFn: () => campApi.decision(id, language),
    staleTime: 'static',
    gcTime: 0,
  });
  const question = query.data ?? null;
  const answer = useMutation({
    mutationFn: ({ slot, uci }: { slot: string; uci: string }) =>
      campApi.decide(id, {
        slot,
        uci,
        hinted,
        language,
        timeMs: Math.min(Date.now() - askedAt.current, CAMP_MAX_TIME_MS),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROGRAMS_KEY }),
  });
  // Another language brings another question, which the last answer says nothing of.
  const mine = answer.variables?.slot === question?.slot;
  useEffect(() => {
    askedAt.current = Date.now();
  }, [question]);

  return {
    question,
    loading: query.isPending,
    loadFailed: query.isError,
    reload: () => void query.refetch(),
    hinted,
    hint: () => setHinted(true),
    chosen: (mine && answer.variables?.uci) || null,
    answer: (mine && answer.data) || null,
    answering: answer.isPending,
    failed: mine && answer.isError,
    choose: (uci: string) => {
      if (question && !answer.isPending && !(mine && answer.data)) {
        answer.mutate({ slot: question.slot, uci });
      }
    },
    next: () => {
      answer.reset();
      setHinted(false);
      setRound((n) => n + 1);
    },
  };
}
