import type { DailyPlanView, StreakRule } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '../queryClient.js';
import { playSound } from '../sound.js';
import { readStorage, writeStorage } from '../storage.js';
import { fetchPlan, saveStreakRule } from './api.js';
import { useTrainingSession } from './session.js';

const CELEBRATED_KEY = 'sparring.planDone';

/**
 * Once per day and device, the first time a finished plan is shown. Before the first tap the
 * browser blocks sound and vibration, so the fanfare waits for one.
 */
function celebrate(view: DailyPlanView) {
  const play = () => {
    if (readStorage(CELEBRATED_KEY) === view.day) return;
    writeStorage(CELEBRATED_KEY, view.day);
    playSound('planDone');
  };
  if (!view.done || readStorage(CELEBRATED_KEY) === view.day) return;
  if (navigator.userActivation?.hasBeenActive ?? true) return play();
  for (const type of ['pointerup', 'keydown'])
    window.addEventListener(type, play, { once: true, capture: true });
}

const planQuery = {
  queryKey: ['plan'],
  queryFn: async () => {
    const view = await fetchPlan();
    celebrate(view);
    return view;
  },
};

export const reloadPlan = () =>
  queryClient.fetchQuery({ ...planQuery, staleTime: 0 }).catch(() => undefined);

export async function setStreakRule(rule: StreakRule) {
  await saveStreakRule(rule);
  await reloadPlan();
}

/** `refetchMs` keeps the plan up to date while the player works through it. */
export function usePlan(enabled: boolean, refetchMs?: number) {
  const query = useQuery({
    ...planQuery,
    enabled,
    staleTime: 0,
    refetchInterval: refetchMs ?? false,
  });
  return {
    plan: (enabled && query.data) || null,
    failed: enabled && query.isError,
    retry: () => void query.refetch(),
  };
}

export function forgetPlan() {
  useTrainingSession.getState().stop();
  void queryClient.resetQueries({ queryKey: planQuery.queryKey });
}
