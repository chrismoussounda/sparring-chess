import type { DailyPlanView, StreakRule } from '@sparring/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { fetchPlan, saveStreakRule } from './api.js';

/** Shared by the home page and the settings sheet, so a rule change shows on both. */
let plan: DailyPlanView | null = null;
let failed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export async function reloadPlan() {
  try {
    plan = await fetchPlan();
    failed = false;
  } catch {
    failed = true;
  }
  emit();
}

export async function setStreakRule(rule: StreakRule) {
  await saveStreakRule(rule);
  await reloadPlan();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePlan(enabled: boolean) {
  const current = useSyncExternalStore(subscribe, () => plan);
  const error = useSyncExternalStore(subscribe, () => failed);
  useEffect(() => {
    if (enabled) void reloadPlan();
  }, [enabled]);
  return { plan: enabled ? current : null, failed: enabled && error };
}

export function forgetPlan() {
  plan = null;
  failed = false;
  emit();
}
