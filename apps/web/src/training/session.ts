import type { PlanItemView } from '@sparring/shared';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type StepKind = PlanItemView['kind'];

interface TrainingSession {
  /** The plan's day the player started; a session left open overnight is over. */
  day: string | null;
  current: StepKind | null;
  skipped: StepKind[];
  start: (day: string, step: StepKind) => void;
  goTo: (step: StepKind) => void;
  skip: (step: StepKind) => void;
  stop: () => void;
}

const OFF = { day: null, current: null, skipped: [] };

export const useTrainingSession = create<TrainingSession>()(
  persist(
    (set) => ({
      ...OFF,
      start: (day, step) => set({ day, current: step, skipped: [] }),
      // Opening a step the player skipped earlier takes it back into the session.
      goTo: (step) => set((s) => ({ current: step, skipped: s.skipped.filter((k) => k !== step) })),
      skip: (step) => set((s) => ({ skipped: [...s.skipped, step] })),
      stop: () => set(OFF),
    }),
    { name: 'sparring.trainingSession' },
  ),
);

/** The first step still to do, or null when every one is done or skipped. */
export const nextStep = (items: readonly PlanItemView[], skipped: readonly StepKind[]) =>
  items.find((item) => !item.done && !skipped.includes(item.kind)) ?? null;

const MINUTES: Record<StepKind, number> = {
  'build-repertoire': 5,
  drill: 4,
  puzzles: 5,
  endgames: 5,
  game: 15,
  lesson: 5,
  vision: 2,
  review: 5,
};

export const minutesLeft = (items: readonly PlanItemView[]) =>
  items.reduce((sum, item) => sum + (item.done ? 0 : MINUTES[item.kind]), 0);

/** Opening a step from its row starts the guided session too, so the guide shows what comes next. */
export function openStep(day: string, item: PlanItemView) {
  if (item.done) return;
  const session = useTrainingSession.getState();
  if (session.day === day) session.goTo(item.kind);
  else session.start(day, item.kind);
}
