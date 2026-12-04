import type { DailyPlanView, StreakRule } from '@sparring/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { playSound } from '../sound.js';
import { readStorage, writeStorage } from '../storage.js';
import { fetchPlan, saveStreakRule } from './api.js';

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

/** Shared by the home page and the settings sheet, so a rule change shows on both. */
let plan: DailyPlanView | null = null;
let failed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export async function reloadPlan() {
  try {
    plan = await fetchPlan();
    failed = false;
    celebrate(plan);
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
