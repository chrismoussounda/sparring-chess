import type {
  DailyPlanView,
  GoalInput,
  GoalsResponse,
  GoalView,
  StreakRule,
} from '@sparring/shared';
import { apiFetch } from '../players/api.js';

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const fetchPlan = async () =>
  (await apiFetch<DailyPlanView>(`/training/plan?tz=${encodeURIComponent(timeZone())}`))!;

export const saveStreakRule = (streakRule: StreakRule) =>
  apiFetch('/training/settings', { method: 'PATCH', body: JSON.stringify({ streakRule }) });

export const markReviewed = (gameId: string) =>
  apiFetch(`/games/${encodeURIComponent(gameId)}/reviewed`, { method: 'POST' });

export const fetchGoals = async () => (await apiFetch<GoalsResponse>('/goals'))!;

export const createGoal = async (goal: GoalInput) =>
  (await apiFetch<GoalView>('/goals', { method: 'POST', body: JSON.stringify(goal) }))!;

export const removeGoal = (id: string) =>
  apiFetch(`/goals/${encodeURIComponent(id)}`, { method: 'DELETE' });
